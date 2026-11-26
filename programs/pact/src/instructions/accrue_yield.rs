use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    errors::PactError,
    math,
    state::{Config, Pact, PactStatus},
};

/// Permissionless. Accrues yield up to `min(now, term_end)` and moves it out of
/// the yield source: `to_index` into the vault, the reserve skim into the
/// reserve. If the source cannot cover the accrual, everything is scaled down.
#[derive(Accounts)]
pub struct AccrueYield<'info> {
    #[account(
        mut,
        seeds = [b"pact", pact.creator.as_ref(), &pact.pact_id.to_le_bytes()],
        bump = pact.bump,
    )]
    pub pact: Account<'info, Pact>,

    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [b"yield_src"],
        bump,
        token::mint = mint,
        token::authority = config,
    )]
    pub yield_src: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [b"vault", pact.key().as_ref()],
        bump = pact.vault_bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [b"reserve", pact.key().as_ref()],
        bump = pact.reserve_bump,
        token::mint = mint,
        token::authority = pact,
    )]
    pub reserve: Account<'info, TokenAccount>,

    #[account(address = pact.mint @ PactError::WrongMint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

impl<'info> AccrueYield<'info> {
    pub fn apply(&mut self) -> Result<()> {
        require!(self.pact.status == PactStatus::Active, PactError::NotActive);

        let now = Clock::get()?.unix_timestamp;
        let accrual = math::accrue(
            self.pact.total_weight,
            self.pact.yield_rate,
            self.pact.last_accrual_ts,
            now,
            self.pact.term_end,
            self.pact.reserve_skim_bps,
            self.yield_src.amount,
        )
        .map_err(|_| PactError::MathOverflow)?;

        let end = now.min(self.pact.term_end);
        if accrual.gross == 0 {
            self.pact.last_accrual_ts = self.pact.last_accrual_ts.max(end);
            return Ok(());
        }

        let bump = [self.config.bump];
        let seeds: &[&[u8]] = &[b"config", &bump];
        let signer = &[seeds];

        if accrual.to_index > 0 {
            let cpi = CpiContext::new_with_signer(
                self.token_program.to_account_info(),
                TransferChecked {
                    from: self.yield_src.to_account_info(),
                    mint: self.mint.to_account_info(),
                    to: self.vault.to_account_info(),
                    authority: self.config.to_account_info(),
                },
                signer,
            );
            token::transfer_checked(cpi, accrual.to_index, self.mint.decimals)?;
        }

        if accrual.skim > 0 {
            let cpi = CpiContext::new_with_signer(
                self.token_program.to_account_info(),
                TransferChecked {
                    from: self.yield_src.to_account_info(),
                    mint: self.mint.to_account_info(),
                    to: self.reserve.to_account_info(),
                    authority: self.config.to_account_info(),
                },
                signer,
            );
            token::transfer_checked(cpi, accrual.skim, self.mint.decimals)?;
        }

        self.pact.yield_index = self
            .pact
            .yield_index
            .checked_add(accrual.index_delta)
            .ok_or(PactError::MathOverflow)?;
        self.pact.last_accrual_ts = end;

        Ok(())
    }
}
