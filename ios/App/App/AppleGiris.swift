import AuthenticationServices
import Capacitor
import CryptoKit

/// Apple'ın kendi giriş penceresi; src/platform/ios.ts çağırır. Kimliği Supabase doğrular.
@objc(AppleGiris)
class AppleGiris: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "AppleGiris"
    let jsName = "AppleGiris"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)]
    /// Pencere açıkken yanıt bekleyen istek
    private var call: CAPPluginCall?
    private var nonce = ""

    @objc func ask(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.call?.reject("Yerine yenisi açıldı", "vazgecti")
            self.call = call
            self.nonce = UUID().uuidString + UUID().uuidString
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            // Apple özetini imzalar, Supabase aslıyla karşılaştırır: ele geçen kimlik yeniden kullanılamaz
            request.nonce = SHA256.hash(data: Data(self.nonce.utf8)).map { String(format: "%02x", $0) }.joined()
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }
}

extension AppleGiris: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        defer { call = nil }
        guard let id = authorization.credential as? ASAuthorizationAppleIDCredential,
              let token = id.identityToken.flatMap({ String(data: $0, encoding: .utf8) }),
              let code = id.authorizationCode.flatMap({ String(data: $0, encoding: .utf8) })
        else {
            call?.reject("Apple kimlik vermedi", "olmadi")
            return
        }
        call?.resolve(["token": token, "nonce": nonce, "code": code, "name": id.fullName?.givenName ?? ""])
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let cancelled = (error as? ASAuthorizationError)?.code == .canceled
        call?.reject(error.localizedDescription, cancelled ? "vazgecti" : "olmadi")
        call = nil
    }
}
