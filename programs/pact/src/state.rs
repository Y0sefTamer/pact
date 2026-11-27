use anchor_lang::prelude::*;

/// Fixed-point scale for yield and bonus indices.
pub const SCALE: u128 = 1_000_000_000_000;
/// Basis points denominator.
pub const BPS: u64 = 10_000;
/// Share of a forfeited yield that stays with the remaining members.
pub const STAYER_SHARE_BPS: u16 = 7_000;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
#[repr(u8)]
pub enum PactStatus {
    Open,
    Active,
    Matured,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
#[repr(u8)]
pub enum MemberStatus {
    Joined,
    Funded,
    Exited,
    Waived,
    Claimed,
}

/// Program-wide settings. Seeds: `["config"]`.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub mint: Pubkey,
    /// Token account that funds yield. Seeds: `["yield_src"]`, authority = this PDA.
    pub yield_src: Pubkey,
    pub bump: u8,
}

/// One group commitment. Seeds: `["pact", creator, pact_id_le]`.
#[account]
#[derive(InitSpace)]
pub struct Pact {
    pub creator: Pubkey,
    pub pact_id: u64,
    pub mint: Pubkey,
    pub template: u8,
    pub start_ts: i64,
    pub term_end: i64,
    pub last_accrual_ts: i64,
    pub min_deposit: u64,
    pub min_members: u8,
    pub max_members: u8,
    /// Yield per weight per second, scaled by `SCALE`.
    pub yield_rate: u64,
    pub reserve_skim_bps: u16,
    pub quorum_bps: u16,
    pub completion_bps: u16,
    pub waiver_vote_secs: i64,
    pub max_waivers: u8,
    pub status: PactStatus,
    pub member_count: u8,
    pub funded_count: u8,
    pub start_count: u8,
    pub waived_count: u8,
    pub total_weight: u64,
    pub yield_index: u128,
    pub bonus_index: u128,
    pub completion_met: bool,
    pub completion_pool: u64,
    pub completion_weight: u64,
    pub vault_bump: u8,
    pub reserve_bump: u8,
    pub bump: u8,
}

/// One member's position in a pact. Seeds: `["member", pact, owner]`.
#[account]
#[derive(InitSpace)]
pub struct Member {
    pub pact: Pubkey,
    pub owner: Pubkey,
    pub principal: u64,
    pub status: MemberStatus,
    pub joined_at: i64,
    pub left_at: i64,
    /// Bump of this member's inbox token account, seeds `["inbox", member]`.
    pub inbox_bump: u8,
    pub bump: u8,
}

/// One hardship request. Seeds: `["waiver", member]`, so a member can only ever
/// have one request per pact.
#[account]
#[derive(InitSpace)]
pub struct WaiverRequest {
    pub pact: Pubkey,
    /// The requester's `Member` PDA.
    pub member: Pubkey,
    pub owner: Pubkey,
    /// Reason tag; the free text lives off-chain.
    pub reason: u8,
    pub created_at: i64,
    pub expires_at: i64,
    /// Weight allowed to vote: every funded member except the requester,
    /// snapshotted at request time.
    pub eligible_weight: u64,
    pub yes_weight: u64,
    pub executed: bool,
    pub bump: u8,
}

/// One support vote. Seeds: `["vote", waiver, voter_member]`, so a member can
/// only vote once per request.
#[account]
#[derive(InitSpace)]
pub struct WaiverVote {
    pub waiver: Pubkey,
    /// The voter's `Member` PDA.
    pub voter: Pubkey,
    pub weight: u64,
    pub bump: u8,
}
