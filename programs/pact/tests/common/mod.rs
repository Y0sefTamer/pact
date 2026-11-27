//! Shared LiteSVM harness for the Pact program tests.
//!
//! Every test builds its own VM, deploys `target/deploy/pact.so`, and drives real
//! transactions (no mocked CPIs). Time moves only through `warp`, which rewrites
//! the `Clock` sysvar — never sleeps.

#![allow(dead_code)]

use anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas};
use litesvm::LiteSVM;
use solana_sdk::program_pack::Pack;
use solana_sdk::{
    account::Account,
    clock::Clock,
    instruction::Instruction,
    signature::{Keypair, Signer},
    transaction::Transaction,
};
use spl_token::state::{Account as TokenAccountState, AccountState, Mint};

pub use anchor_lang::prelude::Pubkey;

pub const USDC: u64 = 1_000_000; // 6 decimals
pub const BASE_TS: i64 = 1_000_000;
pub const SKIM_BPS: u16 = 1_000;
/// 0.1% per second, scaled by 1e12.
pub const RATE: u64 = 1_000_000_000;

pub fn find(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &pact::ID).0
}

pub fn config_pda() -> Pubkey {
    find(&[b"config"])
}

pub fn yield_src_pda() -> Pubkey {
    find(&[b"yield_src"])
}

pub fn pact_pda(creator: &Pubkey, pact_id: u64) -> Pubkey {
    find(&[b"pact", creator.as_ref(), &pact_id.to_le_bytes()])
}

pub fn vault_pda(pact: &Pubkey) -> Pubkey {
    find(&[b"vault", pact.as_ref()])
}

pub fn reserve_pda(pact: &Pubkey) -> Pubkey {
    find(&[b"reserve", pact.as_ref()])
}

pub fn member_pda(pact: &Pubkey, owner: &Pubkey) -> Pubkey {
    find(&[b"member", pact.as_ref(), owner.as_ref()])
}

pub fn inbox_pda(member: &Pubkey) -> Pubkey {
    find(&[b"inbox", member.as_ref()])
}

pub fn waiver_pda(member: &Pubkey) -> Pubkey {
    find(&[b"waiver", member.as_ref()])
}

pub fn vote_pda(waiver: &Pubkey, voter_member: &Pubkey) -> Pubkey {
    find(&[b"vote", waiver.as_ref(), voter_member.as_ref()])
}

pub struct Harness {
    pub svm: LiteSVM,
    pub payer: Keypair,
    pub mint: Pubkey,
    pub payer_token: Pubkey,
}

impl Harness {
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        let so =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/deploy/pact.so");
        svm.add_program_from_file(pact::ID, so)
            .expect("deploy pact.so (run `anchor build` first)");

        let payer_keypair = Keypair::new();
        let payer = payer_keypair.pubkey();
        svm.airdrop(&payer, 100_000_000_000).unwrap();

        let mut h = Self {
            svm,
            payer: payer_keypair,
            mint: Pubkey::default(),
            payer_token: Pubkey::default(),
        };
        h.warp(BASE_TS);
        h.mint = h.create_mint(6);
        h.payer_token = h.create_token_account(payer, 1_000 * USDC);
        h
    }

    /// Forces a fresh blockhash so two otherwise-identical transactions are not
    /// rejected as duplicates by the VM.
    pub fn expire_blockhash(&mut self) {
        self.svm.expire_blockhash();
    }

    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn warp(&mut self, unix_timestamp: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = unix_timestamp;
        self.svm.set_sysvar(&clock);
    }

    pub fn create_mint(&mut self, decimals: u8) -> Pubkey {
        let mint = Pubkey::new_unique();
        let data = Mint {
            mint_authority: solana_sdk::program_option::COption::Some(self.payer.pubkey()),
            supply: 1_000_000 * USDC,
            decimals,
            is_initialized: true,
            freeze_authority: solana_sdk::program_option::COption::None,
        };
        let mut bytes = vec![0u8; Mint::LEN];
        spl_token::state::Mint::pack(data, &mut bytes).unwrap();
        self.svm
            .set_account(
                mint,
                Account {
                    lamports: self.svm.minimum_balance_for_rent_exemption(Mint::LEN),
                    data: bytes,
                    owner: spl_token::ID,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
        mint
    }

    pub fn create_token_account(&mut self, owner: Pubkey, amount: u64) -> Pubkey {
        let account = Pubkey::new_unique();
        self.write_token_account(account, owner, amount);
        account
    }

    pub fn write_token_account(&mut self, account: Pubkey, owner: Pubkey, amount: u64) {
        let data = TokenAccountState {
            mint: self.mint,
            owner,
            amount,
            delegate: solana_sdk::program_option::COption::None,
            state: AccountState::Initialized,
            is_native: solana_sdk::program_option::COption::None,
            delegated_amount: 0,
            close_authority: solana_sdk::program_option::COption::None,
        };
        let mut bytes = vec![0u8; TokenAccountState::LEN];
        TokenAccountState::pack(data, &mut bytes).unwrap();
        self.svm
            .set_account(
                account,
                Account {
                    lamports: self
                        .svm
                        .minimum_balance_for_rent_exemption(TokenAccountState::LEN),
                    data: bytes,
                    owner: spl_token::ID,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
    }

    pub fn token_balance(&self, account: Pubkey) -> u64 {
        let acc = self
            .svm
            .get_account(&account)
            .expect("token account exists");
        TokenAccountState::unpack(&acc.data)
            .expect("token account data")
            .amount
    }

    pub fn pact_state(&self, pact: Pubkey) -> pact::state::Pact {
        let acc = self.svm.get_account(&pact).expect("pact exists");
        pact::state::Pact::try_deserialize(&mut acc.data.as_slice()).expect("pact state")
    }

    pub fn member_state(&self, member: Pubkey) -> pact::state::Member {
        let acc = self.svm.get_account(&member).expect("member exists");
        pact::state::Member::try_deserialize(&mut acc.data.as_slice()).expect("member state")
    }

    /// Sends a transaction, panicking with program logs when it fails.
    pub fn send(
        &mut self,
        ixs: &[Instruction],
        signers: &[&Keypair],
    ) -> litesvm::types::TransactionMetadata {
        // Fresh blockhash: two identical instruction sequences must not be
        // rejected as duplicate transactions.
        self.svm.expire_blockhash();
        let tx = Transaction::new_signed_with_payer(
            ixs,
            Some(&self.payer.pubkey()),
            signers,
            self.svm.latest_blockhash(),
        );
        match self.svm.send_transaction(tx) {
            Ok(meta) => meta,
            Err(failed) => panic!(
                "transaction failed: {:?}\nlogs:\n{}",
                failed.err,
                failed.meta.logs.join("\n")
            ),
        }
    }

    /// Sends a transaction and expects it to fail.
    pub fn send_err(
        &mut self,
        ixs: &[Instruction],
        signers: &[&Keypair],
    ) -> litesvm::types::FailedTransactionMetadata {
        self.svm.expire_blockhash();
        let tx = Transaction::new_signed_with_payer(
            ixs,
            Some(&self.payer.pubkey()),
            signers,
            self.svm.latest_blockhash(),
        );
        match self.svm.send_transaction(tx) {
            Ok(meta) => panic!("expected failure, got success: {:?}", meta.signature),
            Err(failed) => failed,
        }
    }

    // ----- Pact instructions -------------------------------------------------

    pub fn init_config(&mut self) {
        let ix = Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::InitConfig {
                authority: self.payer.pubkey(),
                config: config_pda(),
                mint: self.mint,
                yield_src: yield_src_pda(),
                token_program: spl_token::ID,
                system_program: solana_sdk::system_program::ID,
                rent: solana_sdk::sysvar::rent::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::InitConfig {}.data(),
        };
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    pub fn fund_yield_src(&mut self, amount: u64) {
        let ix = spl_token::instruction::transfer(
            &spl_token::ID,
            &self.payer_token,
            &yield_src_pda(),
            &self.payer.pubkey(),
            &[],
            amount,
        )
        .unwrap();
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    pub fn create_pact(&mut self, params: CreatePactParams) -> Pubkey {
        let pact = pact_pda(&self.payer.pubkey(), params.pact_id);
        let ix = Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::CreatePact {
                creator: self.payer.pubkey(),
                fee_payer: self.payer.pubkey(),
                config: config_pda(),
                pact,
                vault: vault_pda(&pact),
                reserve: reserve_pda(&pact),
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: solana_sdk::system_program::ID,
                rent: solana_sdk::sysvar::rent::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::CreatePact {
                pact_id: params.pact_id,
                template: 0,
                start_ts: params.start_ts,
                term_end: params.term_end,
                min_deposit: params.min_deposit,
                min_members: params.min_members,
                max_members: params.max_members,
                yield_rate: params.yield_rate,
                reserve_skim_bps: params.reserve_skim_bps,
                quorum_bps: params.quorum_bps,
                completion_bps: params.completion_bps,
                waiver_vote_secs: params.waiver_vote_secs,
                max_waivers: params.max_waivers,
            }
            .data(),
        };
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
        pact
    }

    pub fn join_pact(&mut self, pact: Pubkey, member: &Keypair) {
        let member_pda = member_pda(&pact, &member.pubkey());
        let ix = Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::JoinPact {
                member_owner: member.pubkey(),
                fee_payer: self.payer.pubkey(),
                pact,
                member: member_pda,
                inbox: inbox_pda(&member_pda),
                config: config_pda(),
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: solana_sdk::system_program::ID,
                rent: solana_sdk::sysvar::rent::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::JoinPact {}.data(),
        };
        self.send(&[ix], &[member, &self.payer.insecure_clone()]);
    }

    pub fn fund_inbox(&mut self, pact: Pubkey, member: &Keypair, amount: u64) {
        let inbox = inbox_pda(&member_pda(&pact, &member.pubkey()));
        let ix = spl_token::instruction::transfer(
            &spl_token::ID,
            &self.payer_token,
            &inbox,
            &self.payer.pubkey(),
            &[],
            amount,
        )
        .unwrap();
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    pub fn reconcile(&mut self, pact: Pubkey, member: &Keypair) {
        let member_pda = member_pda(&pact, &member.pubkey());
        let ix = Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::ReconcileDeposit {
                pact,
                member: member_pda,
                inbox: inbox_pda(&member_pda),
                vault: vault_pda(&pact),
                mint: self.mint,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::ReconcileDeposit {}.data(),
        };
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    pub fn start_pact(&mut self, pact: Pubkey) {
        let ix = Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::StartPact { pact }.to_account_metas(None),
            data: pact::instruction::StartPact {}.data(),
        };
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    pub fn accrue(&mut self, pact: Pubkey) {
        let ix = Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::AccrueYield {
                pact,
                config: config_pda(),
                yield_src: yield_src_pda(),
                vault: vault_pda(&pact),
                reserve: reserve_pda(&pact),
                mint: self.mint,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::AccrueYield {}.data(),
        };
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    pub fn early_exit_ix(
        &self,
        pact: Pubkey,
        member: &Keypair,
        destination: Pubkey,
    ) -> Instruction {
        Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::EarlyExit {
                member_owner: member.pubkey(),
                fee_payer: self.payer.pubkey(),
                pact,
                member: member_pda(&pact, &member.pubkey()),
                vault: vault_pda(&pact),
                reserve: reserve_pda(&pact),
                destination,
                mint: self.mint,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::EarlyExit {}.data(),
        }
    }

    pub fn early_exit(&mut self, pact: Pubkey, member: &Keypair, destination: Pubkey) {
        let ix = self.early_exit_ix(pact, member, destination);
        let fee_payer = self.payer.insecure_clone();
        self.send(&[ix], &[member, &fee_payer]);
    }

    pub fn request_waiver_ix(&self, pact: Pubkey, owner: &Keypair, reason: u8) -> Instruction {
        let member = member_pda(&pact, &owner.pubkey());
        Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::RequestWaiver {
                member_owner: owner.pubkey(),
                fee_payer: self.payer.pubkey(),
                pact,
                member,
                waiver: waiver_pda(&member),
                system_program: solana_sdk::system_program::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::RequestWaiver { reason }.data(),
        }
    }

    pub fn request_waiver(&mut self, pact: Pubkey, owner: &Keypair, reason: u8) {
        let ix = self.request_waiver_ix(pact, owner, reason);
        let fee_payer = self.payer.insecure_clone();
        self.send(&[ix], &[owner, &fee_payer]);
    }

    pub fn vote_waiver_ix(
        &self,
        pact: Pubkey,
        requester: &Keypair,
        voter: &Keypair,
        destination: Pubkey,
    ) -> Instruction {
        let requester_member = member_pda(&pact, &requester.pubkey());
        let voter_member = member_pda(&pact, &voter.pubkey());
        let waiver = waiver_pda(&requester_member);
        Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::VoteWaiver {
                voter: voter.pubkey(),
                fee_payer: self.payer.pubkey(),
                pact,
                requester_member,
                waiver,
                voter_member,
                vote: vote_pda(&waiver, &voter_member),
                vault: vault_pda(&pact),
                destination,
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: solana_sdk::system_program::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::VoteWaiver {}.data(),
        }
    }

    pub fn vote_waiver(
        &mut self,
        pact: Pubkey,
        requester: &Keypair,
        voter: &Keypair,
        destination: Pubkey,
    ) {
        let ix = self.vote_waiver_ix(pact, requester, voter, destination);
        let fee_payer = self.payer.insecure_clone();
        self.send(&[ix], &[voter, &fee_payer]);
    }

    pub fn waiver_state(&self, member: Pubkey) -> pact::state::WaiverRequest {
        let account = waiver_pda(&member);
        let acc = self.svm.get_account(&account).expect("waiver exists");
        pact::state::WaiverRequest::try_deserialize(&mut acc.data.as_slice()).expect("waiver state")
    }

    pub fn finalize(&mut self, pact: Pubkey) {
        let ix = Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::FinalizePact {
                pact,
                reserve: reserve_pda(&pact),
                mint: self.mint,
            }
            .to_account_metas(None),
            data: pact::instruction::FinalizePact {}.data(),
        };
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    pub fn claim_ix(&self, pact: Pubkey, member: &Keypair, destination: Pubkey) -> Instruction {
        Instruction {
            program_id: pact::ID,
            accounts: pact::accounts::ClaimMatured {
                pact,
                member: member_pda(&pact, &member.pubkey()),
                vault: vault_pda(&pact),
                reserve: reserve_pda(&pact),
                destination,
                mint: self.mint,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
            data: pact::instruction::ClaimMatured {}.data(),
        }
    }

    pub fn claim(&mut self, pact: Pubkey, member: &Keypair, destination: Pubkey) {
        let ix = self.claim_ix(pact, member, destination);
        let payer = self.payer.insecure_clone();
        self.send(&[ix], &[&payer]);
    }

    // ----- Invariant ---------------------------------------------------------

    /// Solvency: every token that left the yield source is either still sitting
    /// in the vault/reserve or was paid to a member; nothing is minted and
    /// nothing is stranded.
    pub fn assert_solvency(&self, pact: Pubkey, deposits: u64, yield_funded: u64, paid: &[u64]) {
        let vault = self.token_balance(vault_pda(&pact));
        let reserve = self.token_balance(reserve_pda(&pact));
        let remaining_yield = self.token_balance(yield_src_pda());
        let paid_total: u64 = paid.iter().sum();

        assert_eq!(
            vault + reserve + paid_total + remaining_yield,
            deposits + yield_funded,
            "token conservation broke: vault {vault} + reserve {reserve} + paid {paid_total} + yield left {remaining_yield} != deposits {deposits} + funded {yield_funded}"
        );
        assert!(
            paid_total <= deposits + (yield_funded - remaining_yield),
            "members were paid more than was saved plus yield actually transferred"
        );
    }
    /// Joins, funds and reconciles `count` fresh members into an Open pact.
    pub fn join_and_fund(&mut self, pact: Pubkey, count: usize, principal: u64) -> Vec<Keypair> {
        let members: Vec<Keypair> = (0..count).map(|_| Keypair::new()).collect();
        for member in &members {
            self.join_pact(pact, member);
            self.fund_inbox(pact, member, principal);
            self.reconcile(pact, member);
        }
        members
    }

    /// Each member gets a token account of their own to receive payouts.
    pub fn payout_accounts(&mut self, members: &[Keypair]) -> Vec<Pubkey> {
        members
            .iter()
            .map(|member| self.create_token_account(member.pubkey(), 0))
            .collect()
    }
}

pub struct CreatePactParams {
    pub pact_id: u64,
    pub start_ts: i64,
    pub term_end: i64,
    pub min_deposit: u64,
    pub min_members: u8,
    pub max_members: u8,
    pub yield_rate: u64,
    pub reserve_skim_bps: u16,
    pub quorum_bps: u16,
    pub completion_bps: u16,
    pub waiver_vote_secs: i64,
    pub max_waivers: u8,
}

impl Default for CreatePactParams {
    /// A 90-second, 3-member, 10-USDC-each pact at 0.1%/s with a 10% skim.
    fn default() -> Self {
        Self {
            pact_id: 1,
            start_ts: BASE_TS + 10,
            term_end: BASE_TS + 10 + 90,
            min_deposit: 5 * USDC,
            min_members: 2,
            max_members: 4,
            yield_rate: RATE,
            reserve_skim_bps: SKIM_BPS,
            quorum_bps: 5_000,
            completion_bps: 8_000,
            waiver_vote_secs: 3_600,
            max_waivers: 1,
        }
    }
}
