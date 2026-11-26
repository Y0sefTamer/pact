# programs/pact

The Pact Anchor program.

- `src/state.rs` — `Config` (`["config"]`), `Pact` (`["pact", creator, pact_id_le]`),
  `Member` (`["member", pact, owner]`) and the status enums.
- `src/math.rs` — pure `accrue()` / `owed()` with host unit tests (floor rounding, zero weight,
  pro-rata scale-down when the yield source runs low, overflow).
- `src/instructions/` — `init_config`, `create_pact`, `join_pact`. Every token account is a program
  PDA: `vault ["vault", pact]`, `reserve ["reserve", pact]`, `inbox ["inbox", member]`,
  `yield_src ["yield_src"]`, all classic SPL Token.

`anchor build` compiles the SBF program; `cargo test -p pact` runs the math unit tests.
