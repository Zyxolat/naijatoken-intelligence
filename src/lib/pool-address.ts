export function isValidSolanaPoolAddress(address: string): boolean {
  return address.length >= 32 && address.length <= 44 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(address);
}
