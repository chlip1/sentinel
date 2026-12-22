// The Touch ID key of the desktop app, in the Secure Enclave. Electron cannot reach it, and its own `promptTouchID` only
// answers yes or no, which any program could claim. Built by scripts/build.mjs; needs no Apple certificate.
//
// One request as JSON on the standard input, one answer as JSON on the standard output:
//   {"action":"check"}                                       {"works":true}
//   {"action":"create","message":"…","reason":"…"}           {"publicKey":"…","key":"…","signature":"…"}
//   {"action":"sign","message":"…","reason":"…","key":"…"}   {"signature":"…"}
// or {"failure":"cancelled" | "unavailable" | "failed"}. `key` is encrypted by the Secure Enclave for itself.
import CryptoKit
import Foundation
import LocalAuthentication

struct Request: Decodable {
  let action: String
  let message: String?
  let reason: String?
  let key: String?
}

typealias Key = SecureEnclave.P256.Signing.PrivateKey

func answer(_ fields: [String: Any]) -> Never {
  FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: fields))
  exit(0)
}

func fail(_ failure: String, _ why: String) -> Never {
  FileHandle.standardError.write(Data((why + "\n").utf8))
  answer(["failure": failure])
}

func works() -> Bool {
  SecureEnclave.isAvailable && LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
}

/// The chip itself asks for the finger, or the password of the Mac, before every signature.
func ownerPresent() throws -> SecAccessControl {
  var error: Unmanaged<CFError>?
  let flags: SecAccessControlCreateFlags = [.privateKeyUsage, .userPresence]
  let made = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, flags, &error)
  guard let made else { throw error!.takeRetainedValue() as Error }
  return made
}

func sign(_ key: Key, _ message: String) throws -> String {
  try key.signature(for: Data(message.utf8)).derRepresentation.base64EncodedString()
}

let input = FileHandle.standardInput.readDataToEndOfFile()
guard let request = try? JSONDecoder().decode(Request.self, from: input) else { fail("failed", "bad request") }
if request.action == "check" { answer(["works": works()]) }
guard let message = request.message, let reason = request.reason else { fail("failed", "bad request") }
guard works() else { fail("unavailable", "no Secure Enclave or no password on this Mac") }

let context = LAContext()
context.localizedReason = reason
do {
  switch request.action {
  case "create":
    let key = try Key(accessControl: ownerPresent(), authenticationContext: context)
    answer([
      "publicKey": key.publicKey.derRepresentation.base64EncodedString(),
      "key": key.dataRepresentation.base64EncodedString(),
      "signature": try sign(key, message),
    ])
  case "sign":
    guard let data = Data(base64Encoded: request.key ?? "") else { fail("failed", "bad key") }
    let key = try Key(dataRepresentation: data, authenticationContext: context)
    answer(["signature": try sign(key, message)])
  default:
    fail("failed", "unknown action")
  }
} catch let error as NSError {
  let refused = [LAError.userCancel, .appCancel, .systemCancel, .userFallback, .authenticationFailed].map(\.rawValue)
  let cancelled = error.domain == LAError.errorDomain && refused.contains(error.code)
  fail(cancelled ? "cancelled" : "failed", "\(error.domain) \(error.code): \(error.localizedDescription)")
}
