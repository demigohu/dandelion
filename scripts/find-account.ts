// Finds which HD path turns DANDELION_MNEMONIC into a given address. Offline; prints no secrets.
// Usage, in your own terminal:
//   read -s DANDELION_MNEMONIC && export DANDELION_MNEMONIC && node find-account.ts me1…
import { Bip39, EnglishMnemonic, Secp256k1, Slip10, Slip10Curve, keccak256, stringToPath } from "@cosmjs/crypto";
import { rawSecp256k1PubkeyToRawAddress } from "@cosmjs/amino";
import { toBech32 } from "@cosmjs/encoding";

const target = process.argv[2];
const mnemonic = process.env.DANDELION_MNEMONIC?.trim();
if (!target || !mnemonic) throw new Error("Usage: node find-account.ts <me1 address>, with DANDELION_MNEMONIC set.");

const seed = await Bip39.mnemonicToSeed(new EnglishMnemonic(mnemonic));
const paths: string[] = [];
for (let i = 0; i < 20; i++) {
  paths.push(`m/44'/118'/0'/0/${i}`); // Cosmos standard and ME's JS SDK
  paths.push(`m/44'/118'/0'/0/0/${i}`); // the med CLI example in ME's docs
  paths.push(`m/44'/118'/${i}'/0/0`);
  paths.push(`m/44'/60'/0'/0/${i}`); // Ethereum standard
}

let standard = "";
for (const path of paths) {
  const { privkey } = Slip10.derivePath(Slip10Curve.Secp256k1, seed, stringToPath(path));
  const { pubkey } = await Secp256k1.makeKeypair(privkey);
  const cosmos = toBech32("me", rawSecp256k1PubkeyToRawAddress(Secp256k1.compressPubkey(pubkey)));
  const eth = toBech32("me", keccak256(pubkey.slice(1)).slice(-20));
  standard ||= cosmos;
  if (cosmos === target) {
    console.log(`found: ${path}, Cosmos-style key. Set DANDELION_HD_PATH="${path}" and deploy.`);
    process.exit(0);
  }
  if (eth === target) {
    console.log(`found: ${path}, ETH-style key (ethsecp256k1). Tell Claude; signing needs a different signer.`);
    process.exit(0);
  }
}
console.log(`not found in ${paths.length} paths. The standard path gives ${standard}.`);
console.log("This mnemonic probably belongs to a different wallet.");
process.exitCode = 1;
