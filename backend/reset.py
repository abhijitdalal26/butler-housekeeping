"""Explicit operator command for the dedicated fictional property."""

from .db import engine, seed

if __name__ == "__main__":
    print(f"Database {engine.url.database} at {engine.url.host}")
    if (
        input(
            "Erase ALL housekeeping records and seed ten rooms? Type RESET to proceed: "
        )
        == "RESET"
    ):
        seed(reset_demo=True)
        print("Demo restored.")
