use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod math;
pub mod state;

use instructions::*;

declare_id!("jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw");

#[program]
pub mod pact {
    use super::*;

    /// One-time setup. `authority` signs; the mint must already exist on devnet.
    pub fn init_config(ctx: Context<InitConfig>) -> Result<()> {
        ctx.accounts.apply()?;
        ctx.accounts.config.bump = ctx.bumps.config;
        Ok(())
    }

    /// Create a pact and its vault + reserve token accounts.
    #[allow(clippy::too_many_arguments)]
    pub fn create_pact(
        ctx: Context<CreatePact>,
        pact_id: u64,
        template: u8,
        start_ts: i64,
        term_end: i64,
        min_deposit: u64,
        min_members: u8,
        max_members: u8,
        yield_rate: u64,
        reserve_skim_bps: u16,
        quorum_bps: u16,
        completion_bps: u16,
        waiver_vote_secs: i64,
        max_waivers: u8,
    ) -> Result<()> {
        ctx.accounts.apply(
            pact_id,
            template,
            start_ts,
            term_end,
            min_deposit,
            min_members,
            max_members,
            yield_rate,
            reserve_skim_bps,
            quorum_bps,
            completion_bps,
            waiver_vote_secs,
            max_waivers,
        )?;
        let pact = &mut ctx.accounts.pact;
        pact.vault_bump = ctx.bumps.vault;
        pact.reserve_bump = ctx.bumps.reserve;
        pact.bump = ctx.bumps.pact;
        Ok(())
    }

    /// Join an open pact; creates the member and their inbox token account.
    pub fn join_pact(ctx: Context<JoinPact>) -> Result<()> {
        ctx.accounts.apply()?;
        let member = &mut ctx.accounts.member;
        member.inbox_bump = ctx.bumps.inbox;
        member.bump = ctx.bumps.member;
        Ok(())
    }

    /// Permissionless: move a member's inbox balance into the vault.
    pub fn reconcile_deposit(ctx: Context<ReconcileDeposit>) -> Result<()> {
        ctx.accounts.apply()
    }

    /// Permissionless: close the join window and activate the pact.
    pub fn start_pact(ctx: Context<StartPact>) -> Result<()> {
        ctx.accounts.apply()
    }

    /// Permissionless: accrue yield up to min(now, term_end).
    pub fn accrue_yield(ctx: Context<AccrueYield>) -> Result<()> {
        ctx.accounts.apply()
    }

    /// Permissionless: at maturity, snapshot completion and the reserve pool.
    pub fn finalize_pact(ctx: Context<FinalizePact>) -> Result<()> {
        ctx.accounts.apply()
    }

    /// Leave the pact: refund before the start, forfeit-only exit during the term.
    pub fn early_exit(ctx: Context<EarlyExit>) -> Result<()> {
        ctx.accounts.apply()
    }

    /// Ask for a hardship waiver. `reason` is a tag; free text stays off-chain.
    pub fn request_waiver(ctx: Context<RequestWaiver>, reason: u8) -> Result<()> {
        let waiver_bump = ctx.bumps.waiver;
        ctx.accounts.apply(reason, waiver_bump)
    }

    /// Support-only stake-weighted vote; runs the waiver once quorum is met.
    pub fn vote_waiver(ctx: Context<VoteWaiver>) -> Result<()> {
        let vote_bump = ctx.bumps.vote;
        ctx.accounts.apply(vote_bump)
    }

    /// Permissionless: pay a matured member principal + interest + bonus.
    pub fn claim_matured(ctx: Context<ClaimMatured>) -> Result<()> {
        ctx.accounts.apply()
    }
}
