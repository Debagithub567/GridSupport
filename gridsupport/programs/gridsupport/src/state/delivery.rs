use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Delivery {
    pub sponsorship: Pubkey,
    pub rider: Pubkey,
    pub received_at: i64,
    pub bump: u8,
}
impl Delivery {
    pub const SPACE: usize = 8 + Self::INIT_SPACE;
}
