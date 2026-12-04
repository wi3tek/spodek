// Pre-flight (TYLKO ODCZYT) przed Etapem 1 migracji User 1:1 Player.
// Uruchomienie: mongosh "<MONGO_URI>" backend/scripts/mongo/preflight-player-user.js
const hasUser = { $type: "string", $ne: "" };
const validUser = id => { try { return !!db.users.findOne({ _id: ObjectId(id) }, { _id: 1 }); } catch (e) { return false; } };
const guestFilter = { $or: [{ userId: null }, { userId: { $exists: false } }, { userId: "" }] };

print("== P0 indeksy players/users");
printjson(db.players.getIndexes());
printjson(db.users.getIndexes());

print("== P1 userzy z >1 graczem (do demotacji K1)");
printjson(db.players.aggregate([
  { $match: { userId: hasUser } },
  { $group: { _id: "$userId", n: { $sum: 1 }, ids: { $push: "$_id" }, aliases: { $push: "$alias" } } },
  { $match: { n: { $gt: 1 } } }
]).toArray());

print("== P2 dziwne userId");
print("userId == '':", db.players.countDocuments({ userId: "" }));
print("userId nie-string:", db.players.countDocuments({ userId: { $exists: true, $ne: null, $not: { $type: "string" } } }));

print("== P3 aliasNormalized brak / niespójny");
print("brak:", db.players.countDocuments({ $or: [{ aliasNormalized: { $exists: false } }, { aliasNormalized: null }, { aliasNormalized: "" }] }));
print("niespójne:", db.players.find({ alias: { $exists: true } }, { alias: 1, aliasNormalized: 1 })
  .toArray().filter(p => (p.alias || "").trim().toLowerCase() !== p.aliasNormalized).length);

print("== P4 duplikaty aliasu wśród podpiętych (oczekiwane 0)");
printjson(db.players.aggregate([
  { $match: { userId: hasUser } },
  { $group: { _id: "$aliasNormalized", n: { $sum: 1 }, ids: { $push: "$_id" } } },
  { $match: { n: { $gt: 1 } } }
]).toArray());

print("== P5 goście - rozkład createdBy");
printjson(db.players.aggregate([
  { $match: guestFilter },
  { $group: { _id: "$createdBy", n: { $sum: 1 } } }, { $sort: { n: -1 } }
]).toArray());

print("== P6 goście z createdBy niewskazującym istniejącego usera (fallback: owner ligi)");
printjson(db.players.find({ $or: [{ userId: null }, { userId: { $exists: false } }] }, { alias: 1, createdBy: 1 })
  .toArray().filter(p => !p.createdBy || !validUser(p.createdBy)));

print("== P7 goście bez meczu i bez ważnego createdBy (opiekun niewyznaczalny)");
printjson(db.players.find({ $or: [{ userId: null }, { userId: { $exists: false } }] }, { alias: 1, createdBy: 1 })
  .toArray()
  .filter(p => !p.createdBy || !validUser(p.createdBy))
  .filter(p => !db.matches.findOne({ $or: [{ "homeSide.players.playerId": String(p._id) }, { "awaySide.players.playerId": String(p._id) }] }, { leagueId: 1 })));

print("== P8 niespójność AppUser.name vs Player.alias (informacyjnie)");
db.players.find({ userId: hasUser }, { alias: 1, aliasNormalized: 1, userId: 1 }).toArray().forEach(p => {
  let u = null; try { u = db.users.findOne({ _id: ObjectId(p.userId) }, { name: 1 }); } catch (e) {}
  if (!u) print("ORPHAN userId", p.userId, p.alias);
  else if ((u.name || "").trim().toLowerCase() !== p.aliasNormalized) print("MISMATCH", u.name, "|", p.alias);
});
print("nazwy > 40 znaków:", db.users.countDocuments({ $expr: { $gt: [{ $strLenCP: "$name" }, 40] } }));
printjson(db.users.aggregate([{ $group: { _id: { $toLower: "$name" }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]).toArray());

print("== P9 ligi bez sportType (informacyjnie)");
print(db.leagues.countDocuments({ sportType: { $exists: false } }));

print("== P10 mecze wskazujące nieistniejących graczy");
const ids = new Set(db.players.distinct("_id").map(String));
printjson(db.matches.distinct("homeSide.players.playerId").concat(db.matches.distinct("awaySide.players.playerId")).filter(id => id && !ids.has(String(id))));

print("== Liczniki referencyjne (porównać po migracji)");
print("matches:", db.matches.countDocuments(), "player_rating_history:", db.player_rating_history.countDocuments());
