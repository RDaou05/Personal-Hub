import Foundation

struct AccountTransport {
    let api:String
    let stream:String
    let token:String
    var endpoint:URL { URL(string:"https://"+api+".execute-api.us-east-1.amazonaws.com/live/sync")! }
    var socket:URL { URL(string:"wss://"+stream+".execute-api.us-east-1.amazonaws.com/live")! }
    func post(_ request:SyncRequest) async throws -> SyncReply {
        var req=URLRequest(url:endpoint,timeoutInterval:25)
        req.httpMethod="POST"
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
        req.httpBody=try JSONEncoder().encode(request)
        let (data,response)=try await URLSession.shared.data(for:req)
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200: return try JSONDecoder().decode(SyncReply.self,from:data)
        case 403: throw SyncFailure.rejected
        case 409: throw SyncFailure.stale
        case 413: throw SyncFailure.full
        case 400: throw SyncFailure.invalid
        default: throw SyncFailure.unavailable
        }
    }
}
