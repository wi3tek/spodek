package pl.backend.spodek.service;

/** Alias zajęty - mapowany na HTTP 409 z kodem {@link #CODE}. */
public class AliasTakenException extends IllegalStateException {

    public static final String CODE = "ALIAS_TAKEN";

    public AliasTakenException(String message) {
        super(message);
    }
}
