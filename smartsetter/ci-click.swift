// CI only: a real left mouse click at screen point (x, y) in points, top-left origin.
// Build: swiftc -O -o /tmp/ci-click smartsetter/ci-click.swift ; run: /tmp/ci-click 120 20
import CoreGraphics
import Foundation

let args = CommandLine.arguments
guard args.count == 3, let x = Double(args[1]), let y = Double(args[2]) else {
    FileHandle.standardError.write("usage: ci-click x y\n".data(using: .utf8)!)
    exit(2)
}
let p = CGPoint(x: x, y: y)
let src = CGEventSource(stateID: .hidSystemState)
func post(_ type: CGEventType) {
    let e = CGEvent(mouseEventSource: src, mouseType: type, mouseCursorPosition: p, mouseButton: .left)!
    e.post(tap: .cghidEventTap)
    usleep(60000)
}
post(.mouseMoved)
post(.leftMouseDown)
post(.leftMouseUp)
print("clicked \(x),\(y)")
