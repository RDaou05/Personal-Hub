import Foundation

@MainActor final class CloudLink {
    unowned let store:Store
    private var connected=false
    private var registeredStops=Set<String>()
    private var authorizedUntil=Date.distantPast
    private var socketToken=""
    private var updates:Task<Void,Never>?
    private var exchange:Task<Void,Never>?
    private var retry:Task<Void,Never>?
    private var socket:URLSessionWebSocketTask?
    private var full=true
    private var again=false
    func refresh() async {
        full=true
        let pending=exchange
        if !connected { start() } else { changed() }
        let owner=store.login?.id
        await pending?.value
        if store.login?.id==owner { await exchange?.value }
    }
    private var live=false
    private var interval=1
    init(store:Store){ self.store=store }
    func enable(){
        store.change { $0.cloudActive=true }
        store.calendarDelivery.resume()
        start()
    }
    func pause(){
        if let owner=store.login?.id {AlarmDismissal.forget(owner)}
        if store.device.calendarBanners==true {store.calendarDelivery.stop()}
        stop()
        store.change { $0.cloudActive=false }
        store.syncStatus="Paused"
    }
    func stop(){
        registeredStops=[]
        connected=false
        socketToken=""
        live=false
        again=false
        socket?.cancel(with:.goingAway,reason:nil)
        socket=nil
        updates?.cancel();updates=nil
        exchange?.cancel();exchange=nil
        retry?.cancel();retry=nil
    }
    func start(){
        guard store.device.cloudActive==true else { return }
        if connected { changed(); return }
        guard store.login != nil && !store.locked else { return }
        full=true
        connected=true
        store.syncStatus="Connecting…"
        changed()
        updates=Task {
            while !Task.isCancelled {
                let connection=URLSession.shared.webSocketTask(with:AccountTransport(api:Backend.api,stream:Backend.stream,token:"").socket)
                socket=connection
                connection.resume()
                do {
                    let token=try await store.account.token()
                    try Task.checkCancellation()
                    let data=try JSONEncoder().encode(["token":token])
                    try await connection.send(.string(String(decoding:data,as:UTF8.self)))
                    socketToken=token
                    authorizedUntil=Date().addingTimeInterval(360)
                    while !Task.isCancelled {
                        _=try await connection.receive()
                        try Task.checkCancellation()
                        live=true
                        changed()
                    }
                } catch {
                    if Task.isCancelled { return }
                    connection.cancel(with:.goingAway,reason:nil)
                    live=false
                    store.syncStatus="Reconnecting"
                    try? await Task.sleep(for:.seconds(4))
                }
            }
        }
    }
    func changed(){
        guard connected,let owner=store.login?.id,!store.locked else { return }
        if exchange != nil { again=true; return }
        retry?.cancel()
        let force=full
        full=false
        exchange=Task {
            var delay=60
            do {
                let token=try await store.account.token()
                try Task.checkCancellation()
                guard store.login?.id==owner else { throw SyncFailure.rejected }
                let link=AccountTransport(api:Backend.api,stream:Backend.stream,token:token)
                if live && (Date.now >= authorizedUntil || socketToken != token),let socket {
                    let data=try JSONEncoder().encode(["token":token])
                    do { try await socket.send(.string(String(decoding:data,as:UTF8.self))) }
                    catch { socket.cancel(with:.goingAway,reason:nil);live=false }
                    socketToken=token
                    authorizedUntil=Date().addingTimeInterval(360)
                    try Task.checkCancellation()
                }
                let current=store.device
                let cursor=current.cursor?.api==link.api ? current.cursor!:SyncCursor(api:link.api)
                let before=try SyncRecords.encode(current)
                var request=SyncRecords.request(before,cursor:cursor)
                request.full=force
                if !request.changes.isEmpty { store.syncStatus="Sending changes…" }
                let result=try await link.post(request)
                try Task.checkCancellation()
                if let values=result.values {
                    let next=try SyncRecords.receive(values,before:before,revision:result.revision,api:link.api,current:store.device)
                    try store.applySync(next)
                }
                let keys=Set(AlarmOccurrence.queue(store.device,runs:store.planned,now:.now).map(\.key))
                registeredStops.formIntersection(keys)
                let needed=keys.subtracting(registeredStops)
                if !needed.isEmpty && store.login?.id==owner && !store.locked {
                    let grants=AlarmDismissal.grants(needed,owner:owner)
                    if !grants.isEmpty,await AlarmDismissal.register(grants,access:token) {
                        try Task.checkCancellation()
                        registeredStops.formUnion(grants.keys)
                    }
                }
                try Task.checkCancellation()
                store.syncStatus=live ? "Live":"Catching up"
                delay=live ? 15:4
                interval=1
            } catch {
                if Task.isCancelled { return }
                if force { full=true }
                switch error {
                case SyncFailure.rejected: store.syncStatus="Sign in again"
                case SyncFailure.full: store.syncStatus="Sync limit reached"
                case SyncFailure.stale: store.syncStatus="Check workspace version"
                case SyncFailure.invalid, is DecodingError: store.syncStatus="Check records"
                default: store.syncStatus="Offline · retrying"
                }
                delay=interval
                interval=min(interval*2,30)
            }
            guard !Task.isCancelled else { return }
            exchange=nil
            if again { again=false;changed();return }
            retry=Task {
                try? await Task.sleep(for:.seconds(delay))
                guard !Task.isCancelled else { return }
                changed()
            }
        }
    }
}
