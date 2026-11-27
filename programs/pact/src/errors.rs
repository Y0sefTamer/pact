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
    #[msg("The join window is still open")]
    JoinWindowOpen,
    #[msg("Pact is full")]
    PactFull,
    #[msg("Not enough funded members to start")]
    NotEnoughMembers,
    #[msg("Pact is not active")]
    NotActive,
    #[msg("The term has not ended yet")]
    TermNotOver,
    #[msg("The term has ended; claim instead")]
    TermEnded,
    #[msg("Pact has not matured")]
    NotMatured,
    #[msg("Member is not active")]
    MemberNotActive,
    #[msg("Member has not funded")]
    MemberNotFunded,
    #[msg("This pact has used all of its waivers")]
    TooManyWaivers,
    #[msg("There is nobody eligible to vote on this waiver")]
    NoEligibleVoters,
    #[msg("This waiver request has expired")]
    WaiverExpired,
    #[msg("This waiver request already ran")]
    WaiverAlreadyExecuted,
    #[msg("Invalid amount")]
    InvalidAmount,
    #[msg("The vault cannot cover this payout")]
    InsufficientVault,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("The mint does not match the pact")]
    WrongMint,
}
