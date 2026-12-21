import Foundation
import Halyard
import HalyardUI

// An incomplete draft or an unsupported test leaves the input visible.
// The server checks every submit independently.
func draftPresentation(_ props: Props, _ draft: Props) -> [String: InputPresentation]? {
    guard case .object(let config) = props["halyard-components.conditions"],
          case .object(let kinds) = config["kinds"], case .array(let rules) = config["rules"] else { return nil }
    let evaluator = DraftEvaluator(kinds: kinds, prefix: config["prefix"]?.stringValue ?? "", draft: draft)
    var result: [String: InputPresentation] = [:]
    for case .object(let rule) in rules {
        guard let name = rule["name"]?.stringValue else { continue }
        do {
            let shown = try evaluator.test(rule["visible"] ?? .bool(true))
            if !shown { result[name] = .hidden }
            else if rule["always"] == .bool(true) { result[name] = .required }
            else if try evaluator.test(rule["required"] ?? .bool(false)) { result[name] = .required }
            if let confirm = rule["confirm"]?.stringValue { result[confirm] = shown ? .hidden : .required }
        } catch { continue }
    }
    return result
}

private struct DraftEvaluator {
    let kinds: Props
    let prefix: String
    let draft: Props
    enum Failure: Error { case unknown }

    func test(_ expr: JSONValue, _ depth: Int = 0) throws -> Bool {
        guard case .bool(let value) = try evaluate(expr, depth) else { throw Failure.unknown }
        return value
    }

    private func string(_ v: JSONValue) -> String {
        switch v {
        case .bool(let b): String(b)
        case .number(let n): String(n).replacingOccurrences(of: #"\.0$"#, with: "", options: .regularExpression)
        case .array(let a): a.map(string).joined(separator: ", ")
        default: v.stringValue ?? ""
        }
    }

    private func number(_ s: String) -> Double? {
        guard let n = Double(s), n.isFinite,
              s.wholeMatch(of: /^[+-]?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/) != nil else { return nil }
        return n
    }

    func evaluate(_ expr: JSONValue, _ depth: Int) throws -> JSONValue {
        guard depth <= 64 else { throw Failure.unknown }
        if case .bool = expr { return expr }
        guard case .object(let e) = expr, let op = e["op"]?.stringValue else { throw Failure.unknown }
        let text = e["text"]?.stringValue ?? ""
        switch op {
        case "field":
            guard let v = draft[prefix + text], v != .null else { return .null }
            let s = string(v)
            switch kinds[text]?.stringValue {
            case "integer", "decimal":
                if s.isEmpty { return .null }
                guard let n = number(s) else { throw Failure.unknown }
                return .number(n)
            case "boolean":
                if s.isEmpty { return .null }
                guard let b = Bool(s) else { throw Failure.unknown }
                return .bool(b)
            default: return .string(s)
            }
        case "true", "false": return .bool(op == "true")
        case "nil": return .null
        case "string": return .string(text)
        case "number":
            guard let n = number(text) else { throw Failure.unknown }
            return .number(n)
        default: break
        }
        guard case .array(let args) = e["args"], args.count == (op == "not" ? 1 : 2) else { throw Failure.unknown }
        let next = depth + 1
        switch op {
        case "not": return .bool(try !test(args[0], next))
        case "and": return .bool(try test(args[0], next) && test(args[1], next))
        case "or": return .bool(try test(args[0], next) || test(args[1], next))
        default: break
        }
        let a = try evaluate(args[0], next), b = try evaluate(args[1], next)
        let x = string(a), y = string(b)
        if ["==", "!=", "~="].contains(op) {
            let equal: Bool
            switch (a, b) {
            case (.null, _), (_, .null): equal = a == b
            case (.bool, _), (_, .bool): equal = x.lowercased() == y.lowercased()
            case (.number, _), (_, .number): equal = number(x) != nil && number(x) == number(y)
            default: equal = x.utf8.elementsEqual(y.utf8)
            }
            return .bool(equal == (op == "=="))
        }
        if a == .null || b == .null { return .bool(false) }
        if op == "=~" {
            // Avoid running arbitrary backtracking patterns on the UI thread.
            // Support literal matches, anchors and the case-insensitive prefix.
            let insensitive = y.hasPrefix("(?i)")
            var pattern = insensitive ? String(y.dropFirst(4)) : y
            let start = pattern.hasPrefix("^"), end = pattern.hasSuffix("$")
            if start { pattern.removeFirst() }
            if end { pattern.removeLast() }
            guard !pattern.contains(where: { #".*+?[](){}|\^$"#.contains($0) }) else { throw Failure.unknown }
            let value = insensitive ? x.lowercased() : x
            if insensitive { pattern = pattern.lowercased() }
            if x.utf8.count > 10000 { return .bool(false) }
            if start && end { return .bool(value == pattern) }
            if start { return .bool(value.hasPrefix(pattern)) }
            if end { return .bool(value.hasSuffix(pattern)) }
            return .bool(pattern.isEmpty || value.contains(pattern))
        }
        let less: Bool, equal: Bool
        if let m = number(x), let n = number(y) { less = m < n; equal = m == n }
        else { less = x.utf16.lexicographicallyPrecedes(y.utf16); equal = x.utf8.elementsEqual(y.utf8) }
        switch op {
        case "<": return .bool(less)
        case ">": return .bool(!less && !equal)
        case "<=": return .bool(less || equal)
        case ">=": return .bool(!less)
        default: throw Failure.unknown
        }
    }
}
