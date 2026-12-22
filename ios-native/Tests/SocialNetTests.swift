import XCTest
@testable import SocialNet

final class SocialNetTests: XCTestCase {
    func testLogin() throws {
        let proof = try Proof()
        let url = try proof.start()
        XCTAssertEqual(url.host, "social.mangoecosystem.ru")
        XCTAssertEqual(url.path, "/api/v1/auth/oidc/mango/start")
        let params = try XCTUnwrap(URLComponents(url:url, resolvingAgainstBaseURL:false)?.queryItems)
        XCTAssertEqual(params.first { $0.name == "mobile_challenge" }?.value?.count, 43)
        XCTAssertEqual(params.first { $0.name == "mobile_state" }?.value, proof.state)
        XCTAssertFalse(url.absoluteString.contains(proof.verifier))
        let code = String(repeating:"x",count:43)
        let valid = "com.socialnet.mobile://login?state=\(proof.state)&code=\(code)"
        XCTAssertEqual(try proof.code(from:XCTUnwrap(URL(string:valid))),code)
        for item in [valid + "&code=" + code, valid + "#fragment", valid + "&state=" + proof.state,
                     valid.replacingOccurrences(of:"login",with:"other"),
                     valid.replacingOccurrences(of:proof.state,with:"wrong"),
                     valid.replacingOccurrences(of:code,with:"short")] {
            let value = try XCTUnwrap(URL(string:item))
            XCTAssertThrowsError(try proof.code(from:value))
        }
    }

    func testMedia() {
        let id = "396ddddd-b19c-446f-b52d-2e1ea289cee9"
        let path = "/audio/\(id).mp3"
        let good = Song(id:id,title:"Song",artist:"Band",url:path)
        XCTAssertEqual(good.media?.absoluteString,"https://social.mangoecosystem.ru"+path)
        for invalid in [path+"?x", "//other.example"+path, "/audio/../x.mp3"] {
            XCTAssertNil(Song(id:id,title:"",artist:"",url:invalid).media)
        }
    }

    func testTVAcknowledgement() {
        func ready(_ trusted:Bool, _ applied:Int) -> Bool {
            TVState(confirmed:trusted,revision:3,applied:applied,count:2,title:"T",state:"paused").ready
        }
        XCTAssertFalse(ready(false,3))
        XCTAssertFalse(ready(true,2))
        XCTAssertTrue(ready(true,3))
    }
}
