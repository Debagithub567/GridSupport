use anchor_lang::prelude::*;

/// Created only by a successful checked token transfer. No acknowledgement is needed.
#[account]
#[derive(InitSpace)]
pub struct Contribution {
    pub fan: Pubkey,
    pub rider: Pubkey,
    /// Default pubkey denotes direct rider support without expense attribution.
    pub expense: Pubkey,
    pub mint: Pubkey,
    pub source: Pubkey,
    pub recipient: Pubkey,
    pub amount: u64,
    pub nonce: u64,
    pub received_at: i64,
    pub decimals: u8,
    pub bump: u8,
}

impl Contribution {
    pub const SPACE: usize = 8 + Self::INIT_SPACE;
}
