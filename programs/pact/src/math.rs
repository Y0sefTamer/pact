//! Pure math for Pact. No accounts, no CPIs: everything here is unit-tested on
//! the host with `cargo test`.

use crate::state::{BPS, SCALE};

/// Everything one `accrue_yield` call moves, in base units.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Accrual {
    /// Seconds actually accrued (clamped to `term_end`).
    pub dt: u64,
    /// Yield generated before the reserve skim.
    pub gross: u64,
    /// Reserve's cut of `gross`.
    pub skim: u64,
    /// Yield that goes to the members' index.
    pub to_index: u64,
    /// `yield_index` increment for this accrual.
    pub index_delta: u128,
    /// True when the yield source could not cover `gross` and everything was
    /// scaled down pro rata.
    pub scaled: bool,
}

/// `accrue()` from AGENTS.md 4.1, floor rounding, checked throughout.
///
/// - `total_weight`: sum of funded principals, base units.
/// - `yield_rate`: yield per weight per second, scaled by `SCALE`.
/// - `last_accrual_ts` / `now` / `term_end`: unix seconds.
/// - `reserve_skim_bps`: reserve cut of `gross`, out of `BPS`.
/// - `yield_src_amount`: tokens actually sitting in the yield source.
pub fn accrue(
    total_weight: u64,
    yield_rate: u64,
    last_accrual_ts: i64,
    now: i64,
    term_end: i64,
    reserve_skim_bps: u16,
    yield_src_amount: u64,
) -> Result<Accrual, MathError> {
    if reserve_skim_bps as u64 > BPS {
        return Err(MathError::InvalidBps);
    }

    let end = now.min(term_end);
    let dt_i64 = end.saturating_sub(last_accrual_ts).max(0);
    let dt = dt_i64 as u64;

    let gross_u128 = (total_weight as u128)
        .checked_mul(yield_rate as u128)
        .and_then(|v| v.checked_mul(dt as u128))
        .ok_or(MathError::Overflow)?
        / SCALE;

    let gross = u64::try_from(gross_u128).map_err(|_| MathError::Overflow)?;

    let skim = u64::try_from(
        (gross as u128)
            .checked_mul(reserve_skim_bps as u128)
            .ok_or(MathError::Overflow)?
            / (BPS as u128),
    )
    .map_err(|_| MathError::Overflow)?;

    let mut gross = gross;
    let mut skim = skim;
    let mut to_index = gross.checked_sub(skim).ok_or(MathError::Overflow)?;
    let mut scaled = false;

    // The yield source cannot pay for the whole accrual: scale gross, skim and
    // to_index down pro rata, so the source is never over-drawn.
    if gross > yield_src_amount {
        scaled = true;
        if yield_src_amount == 0 {
            gross = 0;
            skim = 0;
            to_index = 0;
        } else {
            let old_gross = gross as u128;
            let available = yield_src_amount as u128;
            skim = u64::try_from(skim as u128 * available / old_gross).map_err(|_| MathError::Overflow)?;
            to_index =
                u64::try_from(to_index as u128 * available / old_gross).map_err(|_| MathError::Overflow)?;
            gross = yield_src_amount;
        }
    }

    let index_delta = if total_weight > 0 {
        (to_index as u128)
            .checked_mul(SCALE)
            .ok_or(MathError::Overflow)?
            / (total_weight as u128)
    } else {
        0
    };

    Ok(Accrual {
        dt,
        gross,
        skim,
        to_index,
        index_delta,
        scaled,
    })
}

/// `owed(m) = principal * yield_index / SCALE + principal * bonus_index / SCALE`.
///
/// Each component is floored independently, so a member can lose at most one
/// base unit per component to rounding.
pub fn owed(principal: u64, yield_index: u128, bonus_index: u128) -> Result<u64, MathError> {
    let yield_part = (principal as u128)
        .checked_mul(yield_index)
        .ok_or(MathError::Overflow)?
        / SCALE;
    let bonus_part = (principal as u128)
        .checked_mul(bonus_index)
        .ok_or(MathError::Overflow)?
        / SCALE;
    u64::try_from(
        yield_part
            .checked_add(bonus_part)
            .ok_or(MathError::Overflow)?,
    )
    .map_err(|_| MathError::Overflow)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MathError {
    Overflow,
    InvalidBps,
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIX_DECIMALS_USDC: u64 = 1_000_000;
    /// ~1.0 per second scaled by SCALE, i.e. a deliberately silly 100%/s so the
    /// arithmetic is easy to read in the assertions.
    const RATE_ONE: u64 = SCALE as u64;
    const RATE_THIRD: u64 = (SCALE / 3) as u64; // 333_333_333_333

    #[test]
    fn floor_rounding_on_yield_and_bonus() {
        // 1 USDC * 1/3 index => 333_333.33 base units, floored to 333_333.
        let yield_part = owed(SIX_DECIMALS_USDC, (SCALE / 3) as u128, 0).unwrap();
        assert_eq!(yield_part, 333_333);

        // 1 USDC * 1/7 bonus index => 142_857.14, floored to 142_857.
        let bonus_part = owed(SIX_DECIMALS_USDC, 0, (SCALE / 7) as u128).unwrap();
        assert_eq!(bonus_part, 142_857);

        // The two components floor independently.
        let both = owed(
            SIX_DECIMALS_USDC,
            (SCALE / 3) as u128,
            (SCALE / 7) as u128,
        )
        .unwrap();
        assert_eq!(both, 333_333 + 142_857);

        // Dust is bounded: a 1-unit principal against a sub-SCALE index owes 0.
        assert_eq!(owed(1, 1, 0).unwrap(), 0);
    }

    #[test]
    fn accrue_floors_each_step() {
        // 1 USDC * 1/3 per second for 1 second => 333_333.33 gross.
        let a = accrue(
            SIX_DECIMALS_USDC,
            RATE_THIRD,
            0,
            1,
            10,
            1_000,
            1_000_000_000,
        )
        .unwrap();

        assert_eq!(a.dt, 1);
        assert_eq!(a.gross, 333_333);
        // 10% skim of 333_333.33 => 33_333.3, floored.
        assert_eq!(a.skim, 33_333);
        assert_eq!(a.to_index, 300_000);
        // 300_000 * SCALE / 1_000_000 = 3e11 exactly.
        assert_eq!(a.index_delta, 300_000 * (SCALE / SIX_DECIMALS_USDC as u128));
        assert!(!a.scaled);
    }

    #[test]
    fn zero_total_weight_does_not_divide_by_zero() {
        let a = accrue(0, RATE_ONE, 0, 90, 120, 1_000, 1_000_000_000).unwrap();
        assert_eq!(a.gross, 0);
        assert_eq!(a.skim, 0);
        assert_eq!(a.to_index, 0);
        assert_eq!(a.index_delta, 0);
    }

    #[test]
    fn dt_clamps_at_term_end_and_never_goes_negative() {
        let a = accrue(SIX_DECIMALS_USDC, RATE_ONE, 10, 1_000, 20, 0, u32::MAX as u64).unwrap();
        assert_eq!(a.dt, 10, "dt = term_end - last_accrual_ts");
        assert_eq!(a.gross, 10 * SIX_DECIMALS_USDC);

        let backwards = accrue(SIX_DECIMALS_USDC, RATE_ONE, 50, 40, 100, 0, u64::MAX).unwrap();
        assert_eq!(backwards.dt, 0);
        assert_eq!(backwards.gross, 0);
    }

    #[test]
    fn pro_rata_scale_down_when_the_source_runs_low() {
        // Gross would be 333_333 but only 100_000 is available.
        let a = accrue(
            SIX_DECIMALS_USDC,
            RATE_THIRD,
            0,
            1,
            10,
            1_000,
            100_000,
        )
        .unwrap();

        assert!(a.scaled);
        assert_eq!(a.gross, 100_000, "gross is capped at the source balance");
        assert_eq!(a.skim, 9_999, "10% skim, scaled down with the gross");
        assert_eq!(a.to_index, 90_000);
        // The two pieces never over-draw the source.
        assert!(a.skim as u128 + a.to_index as u128 <= 100_000);
    }

    #[test]
    fn empty_source_zeroes_the_accrual() {
        let a = accrue(SIX_DECIMALS_USDC, RATE_ONE, 0, 5, 10, 1_000, 0).unwrap();
        assert!(a.scaled);
        assert_eq!(a.gross, 0);
        assert_eq!(a.skim, 0);
        assert_eq!(a.to_index, 0);
        assert_eq!(a.index_delta, 0);
    }

    #[test]
    fn overflow_is_an_error_not_a_wrap() {
        assert_eq!(
            accrue(u64::MAX, u64::MAX, 0, i64::MAX, i64::MAX, 0, u64::MAX),
            Err(MathError::Overflow)
        );
        assert_eq!(owed(u64::MAX, u128::MAX, 0), Err(MathError::Overflow));
    }

    #[test]
    fn skim_bps_must_be_valid() {
        assert_eq!(
            accrue(1, 1, 0, 1, 10, 10_001, u64::MAX),
            Err(MathError::InvalidBps)
        );
    }
}
