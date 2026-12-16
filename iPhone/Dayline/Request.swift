import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

struct DaylineRequest {
    enum Action:String { case note,reminder,event,createGoal,setProgress,addProgress,setTarget,focus }
    let action:Action
    var title:String
    var start:Date?
    var number:Int?

    // Extract dates from the original utterance, never from an invented timestamp.
    static func date(in input:String, marker:String="") -> (Date?,String) {
        let input=input.replacingOccurrences(of:#"\bnoon\b"#,with:"12:00 PM",options:[.caseInsensitive,.regularExpression])
        if let r=input.range(of:#"\bin \d+ (?:minutes?|mins?|hours?|hrs?|days?)\b"#,options:[.regularExpression,.caseInsensitive]) {
            let phrase=input[r].lowercased()
            guard let value=Int(phrase.filter(\.isNumber)),(1...10000).contains(value) else {return(nil,input)}
            let unit:Calendar.Component=phrase.contains("day") ? .day:phrase.contains("h") ? .hour:.minute
            return (Calendar.current.date(byAdding:unit,value:value,to:.now),input.replacingCharacters(in:r,with:marker))
        }
        if let range=input.range(of:#"\b(?:today|tomorrow)(?: at)? 12:00 PM\b"#,options:[.regularExpression,.caseInsensitive]) {
            let calendar=Calendar.current
            let offset=input[range].lowercased().hasPrefix("tomorrow") ? 1:0
            if let day=calendar.date(byAdding:.day,value:offset,to:Date()) {
                return (calendar.date(bySettingHour:12,minute:0,second:0,of:day),input.replacingCharacters(in:range,with:marker))
            }
        }
        guard let detector=try? NSDataDetector(types:NSTextCheckingResult.CheckingType.date.rawValue),
              let match=detector.firstMatch(in:input,range:NSRange(input.startIndex...,in:input)),
              let range=Range(match.range,in:input) else {return (nil,input)}
        return (match.date,input.replacingCharacters(in:range,with:" "+marker+" "))
    }

    // Siri may supply the entire request, or just the answer to the task prompt.
    // Keep the time's position so we only remove words attached to it.
    static func task(_ input:String, allowAnswer:Bool=false) -> DaylineRequest? {
        let options:String.CompareOptions=[.regularExpression,.caseInsensitive]
        let edges=CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn:":,.!?"))
        var text=input.trimmingCharacters(in:edges)
        func strip(_ pattern:String){
            text=text.replacingOccurrences(of:pattern,with:" ",options:options).trimmingCharacters(in:edges)
        }
        strip(#"^(?:(?:please|hey siri|siri|can you|could you|would you|(?:on |in |using |ask |tell )?day\s?line)[, :]+)+"#)
        strip(#"\s+(?:in|on|using) day\s?line$"#)
        let prefix=#"^(?:remind me|don[’']t let me forget|(?:(?:add|make|set|create) (?:me )?(?:a )?(?:new )?|new )?(?:task|reminder|to-do|todo))\b"#
        guard allowAnswer || text.range(of:prefix,options:options) != nil else { return nil }
        strip(prefix)
        guard !text.isEmpty,text.range(of:#"^(?:cancel|don[’']t|do not|never mind)\b"#,options:options)==nil else {return nil}
        let (when,label)=date(in:text,marker:"\u{001F}")
        if when != nil {
            text=label
            strip(#"\b(?:for|at|by|on)\s*\x1F|\x1F"#)
        }
        strip(#"^(?:to|called|named)\b"#)
        strip(#"\s{2,}"#)
        return text.isEmpty ? nil:Self(action:.reminder,title:text,start:when)
    }

    static func noteText(_ input:String) -> String? {
        let phrase=#"^(?:(?:hey )?siri[, ]+)?(?:(?:ask|tell) day\s?line to |(?:in|on) day\s?line[, ]+)?(?:take|make|create|save|add|write) (?:a )?(?:new )?note\b(?: (?:in|on) day\s?line)?[, :]+(?:(?:to|that|saying)\s+)?"#
        let text=input.trimmingCharacters(in:.whitespacesAndNewlines)
        guard let match=text.range(of:phrase,options:[.regularExpression,.caseInsensitive]) else {return nil}
        let content=String(text[match.upperBound...]).trimmingCharacters(in:.whitespacesAndNewlines)
        return content.isEmpty ? nil:content
    }

    static func fallback(_ input:String) -> DaylineRequest? {
        if let note=noteText(input) {return Self(action:.note,title:note)}
        var text=input.trimmingCharacters(in:.whitespacesAndNewlines)
        func matches(_ pattern:String)->Bool { text.range(of:pattern,options:[.regularExpression,.caseInsensitive]) != nil }
        func strip(_ pattern:String){
            text=text.replacingOccurrences(of:pattern,with:" ",options:[.regularExpression,.caseInsensitive])
                .trimmingCharacters(in:CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn:":,.")))
        }
        func number()->Int? {
            guard let r=text.range(of:#"\b\d+\b"#,options:.regularExpression) else {return nil}
            return Int(text[r])
        }
        strip(#"^(?:(?:please|hey|day\s?line|can you|could you|would you|i'd like to|i want to|i need you to)[, ]+)+"#)
        text=text.replacingOccurrences(of:#"^don[’']t let me forget\b"#,with:"remind me",options:[.caseInsensitive,.regularExpression])
        guard !text.isEmpty,!matches(#"\b(don't|don’t|do not|cancel|delete|remove)\b"#) else {return nil}
        if matches(#"^(?:(?:make|save|create|add|take|write) (?:a )?(?:new )?note|note\b|jot|write (?:this )?down|remember that|capture)"#) {
            strip(#"^(?:(?:make|save|create|add|take|write) (?:a )?(?:new )?note|note\b|jot(?: this)?(?: down)?|write (?:this )?down|remember that|capture)\b(?: (?:that|saying|to self))?"#)
            return text.isEmpty ? nil:Self(action:.note,title:text)
        }
        if let plan=task(text) { return plan }
        if matches(#"\bgoal\b|\bprogress\b"#) {
            guard let n=number() else {return nil}
            let action:Action
            if matches(#"\b(create|new|make|start)\b"#){action = .createGoal}
            else if matches(#"\btarget\b"#){action = .setTarget}
            else if matches(#"\b(add|increment|increase|log)\b"#) && !matches(#"progress to \d"#){action = .addProgress}
            else {action = .setProgress}
            strip(#"^(?:please )?(?:set|create|new|make|start|change|update|add|log|increase|increment)\s+"#)
            strip(#"\b(?:goal|my|the|progress|target|a new|a|new|named|called|of|for|to|by|on|with|\d+)\b"#)
            strip(#"\s{2,}"#)
            return text.isEmpty ? nil:Self(action:action,title:text,number:n)
        }
        let focus=matches(#"\b(focus|pomodoro|timer|deep work|concentrate)\b"#)
        let duration=#"\b(?:for )?(?:\d+[ -]?(?:minutes?|mins?|hours?|hrs?)|(?:a )?half an? hour|(?:a )?half hour|an hour)\b"#
        var minutes:Int?
        if let range=text.range(of:duration,options:[.regularExpression,.caseInsensitive]),focus || text[range].lowercased().hasPrefix("for ") {
            let raw=text[range].lowercased()
            if raw.contains("half"){minutes=30}
            else if let n=Int(raw.filter(\.isNumber)),n<=1440 {minutes=n*(raw.contains("h") ? 60:1)}
            else if raw.contains("an hour"){minutes=60}
            else {return nil}
            text.removeSubrange(range)
        }
        if focus {
            if minutes==nil && matches(#"\d|minute|hour"#){return nil}
            return Self(action:.focus,title:"",number:minutes ?? 25)
        }
        if matches(#"\b(calendar|event|schedule|book|block|meeting|appointment|pencil|lunch|dinner)\b"#) {
            let (when,label)=date(in:text)
            text=label
            strip(#"^(?:schedule|book|block(?: off)?|pencil in|add(?: an event)?|create an event)\b"#)
            strip(#"\b(?:on|to|in) (?:my )?calendar\b|^\s*(?:for|to)\s+|\s+(?:at|on|for)$|\s{2,}"#)
            guard let when,!text.isEmpty else {return nil}
            return Self(action:.event,title:text,start:when,number:minutes ?? 60)
        }
        return nil
    }
    static func interpret(_ input:String) async -> DaylineRequest? {
        guard input.count<=1500 else {return nil}
        if let note=noteText(input) {return Self(action:.note,title:note)}
        // Preserve explicit spoken reminder times even when the language model is available.
        if let plan=task(input),plan.start != nil {return plan}
        #if canImport(FoundationModels)
        if #available(iOS 26.0,macOS 26.0,*), SystemLanguageModel.default.isAvailable {
            let session=LanguageModelSession(instructions:"""
            Extract a single requested action from the text. Reject questions, cancellations, negatives, multiple actions or ambiguous requests as unknown. No invented facts.
            Preserve a note's exact content. For a reminder or event omit the time from the title. For goals return just the goal name. Distinguish a progress total (setProgress) from an increment (addProgress) and from changing a target. Return the words indicating when, copied verbatim. Convert duration to minutes. Use -1 for absent numbers.
            """)
            if let result=try? await session.respond(to:input,generating:SpokenPlan.self,options:GenerationOptions(sampling:.greedy)).content {
                guard let action=Action(rawValue:result.action) else {return nil}
                let when=result.when.trimmingCharacters(in:.whitespacesAndNewlines)
                let timed=action == .reminder || action == .event
                let start=timed && !when.isEmpty && input.localizedCaseInsensitiveContains(when) ? date(in:when).0:nil
                if timed && start==nil && (!when.isEmpty || action == .event) {return fallback(input)}
                return Self(action:action,title:result.title,start:start,number:result.amount<0 ? nil:result.amount)
            }
        }
        #endif
        return fallback(input)
    }
}
#if canImport(FoundationModels)
@available(iOS 26.0,macOS 26.0,*)
@Generable private struct SpokenPlan {
    @Guide(.anyOf(["note","reminder","event","createGoal","setProgress","addProgress","setTarget","focus","unknown"]))
    var action:String
    var title:String
    @Guide(description:"Exact date and time phrase from the input, empty if absent. Never include duration.")
    var when:String
    @Guide(description:"Minutes for event or focus, otherwise goal number. -1 when absent.")
    var amount:Int
}
#endif
