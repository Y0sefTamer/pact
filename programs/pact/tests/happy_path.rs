//! Batch 2 Done Criteria: 3 members join → fund inboxes → reconcile → start →
//! warp 90s → accrue → finalize → everyone claims. Payouts equal principal +
//! expected yield, and vault + reserve drain consistently.

mod common;

use common::*;
use solana_sdk::signature::{Keypair, Signer};

/// 10 USDC each for 90 seconds at 0.1%/s with a 10% skim:
///   gross = 30e6 * 1e9 * 90 / 1e12 = 2_700_000
///   skim  = 270_000, to_index = 2_430_000, index += 8.1e13
///   interest per member = 810_000
///   completion pool = 270_000, share each = 90_000
///   payout = 10_000_000 + 810_000 + 90_000 = 10_900_000
const PRINCIPAL: u64 = 10 * USDC;
const EXPECTED_INTEREST: u64 = 810_000;
const EXPECTED_COMPLETION: u64 = 90_000;
const EXPECTED_PAYOUT: u64 = PRINCIPAL + EXPECTED_INTEREST + EXPECTED_COMPLETION;

#[test]
fn happy_path_three_members_90_seconds() {
    let mut h = Harness::new();
    h.init_config();
    h.fund_yield_src(500 * USDC);

    let pact = h.create_pact(Default::default());

    let members: Vec<Keypair> = (0..3).map(|_| Keypair::new()).collect();
    for member in &members {
        h.join_pact(pact, member);
        h.fund_inbox(pact, member, PRINCIPAL);
        h.reconcile(pact, member);
    }

    let after_funding = h.pact_state(pact);
    assert_eq!(after_funding.funded_count, 3, "3 funded members");
    assert_eq!(after_funding.member_count, 3);
    assert_eq!(after_funding.total_weight, 3 * PRINCIPAL);
    assert_eq!(
        h.token_balance(vault_pda(&pact)),
        3 * PRINCIPAL,
        "vault holds exactly the deposits"
    );
    for member in &members {
        let inbox = inbox_pda(&member_pda(&pact, &member.pubkey()));
        assert_eq!(h.token_balance(inbox), 0, "inbox drained by reconcile");
    }

    // Close the join window and activate.
    h.warp(BASE_TS + 10);
    h.start_pact(pact);

    // Warp the 90-second term, accrue, finalize.
    h.warp(BASE_TS + 10 + 90);
    h.accrue(pact);
    h.finalize(pact);

    let matured = h.pact_state(pact);
    assert_eq!(matured.status, pact::state::PactStatus::Matured);
    assert!(matured.completion_met, "3 of 3 completed");
    assert_eq!(matured.yield_index, 81_000_000_000); // 2_430_000 * 1e12 / 30_000_000
    assert_eq!(matured.last_accrual_ts, BASE_TS + 100);
    assert_eq!(h.token_balance(yield_src_pda()), 500 * USDC - 2_700_000);
    assert_eq!(h.token_balance(vault_pda(&pact)), 3 * PRINCIPAL + 2_430_000);
    assert_eq!(h.token_balance(reserve_pda(&pact)), 270_000);

    // Everyone claims into their own token account, without signing.
    let destinations: Vec<_> = members
        .iter()
        .map(|member| h.create_token_account(member.pubkey(), 0))
        .collect();

    let mut paid = Vec::new();
    for (member, destination) in members.iter().zip(&destinations) {
        h.claim(pact, member, *destination);
        let received = h.token_balance(*destination);
        assert_eq!(
            received, EXPECTED_PAYOUT,
            "principal {} + interest {} + completion {}",
            PRINCIPAL, EXPECTED_INTEREST, EXPECTED_COMPLETION
        );
        paid.push(received);

        let member_state = h.member_state(member_pda(&pact, &member.pubkey()));
        assert_eq!(member_state.status, pact::state::MemberStatus::Claimed);
    }

    // Vault and reserve drain consistently.
    assert_eq!(h.token_balance(vault_pda(&pact)), 0, "vault drained");
    assert_eq!(h.token_balance(reserve_pda(&pact)), 0, "reserve drained");

    h.assert_solvency(pact, 3 * PRINCIPAL, 500 * USDC, &paid);

    // Double claim is rejected (fresh blockhash so it is not a duplicate tx).
    h.expire_blockhash();
    let double_claim = h.claim_ix(pact, &members[0], destinations[0]);
    let payer = h.payer.insecure_clone();
    let failed = h.send_err(&[double_claim], &[&payer]);
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains("MemberNotFunded"),
        "double claim should fail with MemberNotFunded, got: {logs}"
    );
}
