use anchor_lang::prelude::*;

#[error_code]
pub enum PactError {
    #[msg("Basis points must be at most 10000")]
    InvalidBps,
    #[msg("term_end must be after start_ts")]
    InvalidTerm,
    #[msg("Invalid member bounds")]
    InvalidMemberBounds,
    #[msg("Pact is not open")]
    PactNotOpen,
    #[msg("The join window is closed")]
    JoinWindowClosed,
    #[msg("Pact is full")]
    PactFull,
    #[msg("Invalid amount")]
    InvalidAmount,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("The mint does not match the pact")]
    WrongMint,
}
