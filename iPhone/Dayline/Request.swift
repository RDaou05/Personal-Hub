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
    static func date(in input:String) -> (Date?,String) {
        let input=input.replacingOccurrences(of:#"\bnoon\b"#,with:"12:00 PM",options:[.caseInsensitive,.regularExpression])
        if let r=input.range(of:#"\bin \d+ (?:minutes?|mins?|hours?|hrs?|days?)\b"#,options:[.regularExpression,.caseInsensitive]) {
            let phrase=input[r].lowercased()
            guard let value=Int(phrase.filter(\.isNumber)),(1...10000).contains(value) else {return(nil,input)}
            let unit:Calendar.Component=phrase.contains("day") ? .day:phrase.contains("h") ? .hour:.minute
            return (Calendar.current.date(byAdding:unit,value:value,to:.now),input.replacingCharacters(in:r,with:""))
        }
        if let range=input.range(of:#"\b(?:today|tomorrow)(?: at)? 12:00 PM\b"#,options:[.regularExpression,.caseInsensitive]) {
            let calendar=Calendar.current
            let offset=input[range].lowercased().hasPrefix("tomorrow") ? 1:0
            if let day=calendar.date(byAdding:.day,value:offset,to:Date()) {
                return (calendar.date(bySettingHour:12,minute:0,second:0,of:day),input.replacingCharacters(in:range,with:""))
            }
        }
        guard let detector=try? NSDataDetector(types:NSTextCheckingResult.CheckingType.date.rawValue),
              let match=detector.firstMatch(in:input,range:NSRange(input.startIndex...,in:input)),
              let range=Range(match.range,in:input) else {return (nil,input)}
        return (match.date,String(input[..<range.lowerBound])+" "+String(input[range.upperBound...]))
    }

    static func fallback(_ input:String) -> DaylineRequest? {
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
        if matches(#"\b(remind|reminder|task|to-do|todo|don't let me forget)\b"#) {
            let (when,label)=date(in:text)
            text=label
            strip(#"^(?:remind me|(?:add|make|set|create) (?:me )?(?:a )?(?:new )?(?:reminder|task|to-do|todo)|task|reminder)\b\s*(?:to\b)?"#)
            strip(#"\s+(?:at|on|by|for)$"#)
            return text.isEmpty ? nil:Self(action:.reminder,title:text,start:when)
        }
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
