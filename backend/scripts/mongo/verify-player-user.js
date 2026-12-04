// Weryfikacja po migracji User 1:1 Player (TYLKO ODCZYT).
// Uruchomienie: mongosh "<MONGO_URI>" backend/scripts/mongo/verify-player-user.js
const idx = db.players.getIndexes();
const byName = n => idx.find(i => i.name === n);
const check = (label, ok) => print((ok ? "OK   " : "FAIL ") + label);

const aliasIdx = byName("player_alias_user_unique_idx");
const userIdx = byName("player_user_unique_idx");
check("player_alias_user_unique_idx (unique + partialFilterExpression)", !!(aliasIdx && aliasIdx.unique && aliasIdx.partialFilterExpression));
check("player_user_unique_idx (unique + partialFilterExpression)", !!(userIdx && userIdx.unique && userIdx.partialFilterExpression));
check("brak starego player_alias_normalized_idx", !byName("player_alias_normalized_idx"));
check("brak starego userId_1", !byName("userId_1"));
check("player_managed_by_idx istnieje", !!byName("player_managed_by_idx"));

const hasUser = { $type: "string", $ne: "" };
const p1 = db.players.aggregate([
  { $match: { userId: hasUser } },
  { $group: { _id: "$userId", n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } }
]).toArray();
check("P1 puste (każdy user max 1 gracz)", p1.length === 0);

const noManager = db.players.countDocuments({ $or: [{ userId: null }, { userId: { $exists: false } }], managedByUserId: { $exists: false } });
print("Goście bez managedByUserId (raport K2):", noManager);
print("Zdemotowani gracze (previousUserId):", db.players.countDocuments({ previousUserId: { $exists: true } }));

print("matches:", db.matches.countDocuments(), "| player_rating_history:", db.player_rating_history.countDocuments(), "(porównaj z preflight)");
printjson(db.migrations.findOne({ _id: "player-user-v1" }));
