const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function isValidSolanaPoolAddress(address: string): boolean {
  if (address.length < 32 || address.length > 44) return false;

  const bytes = [0];
  for (const character of address) {
    const digit = BASE58_ALPHABET.indexOf(character);
    if (digit < 0) return false;

    let carry = digit;
    for (let index = 0; index < bytes.length; index += 1) {
      carry += bytes[index] * 58;
      bytes[index] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  while (bytes.length > 0 && bytes.at(-1) === 0) bytes.pop();
  const leadingZeroBytes = address.match(/^1*/)?.[0].length ?? 0;
  return leadingZeroBytes + bytes.length === 32;
}
