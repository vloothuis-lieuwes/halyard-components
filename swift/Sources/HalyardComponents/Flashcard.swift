import Halyard
import HalyardUI
import SwiftUI

/// What the side of a card belongs to (vocabulary 11.10): another block,
/// content or `flipped` starts on its own side.
struct CardKey: Equatable {
    let id: ID
    let front: String, back: String, image: String
    let flipped: Bool

    @MainActor init(_ item: BlockItem<Components.FlashcardV1>) {
        id = item.id
        front = item.props.front
        back = item.props.back
        image = item.props.image
        flipped = item.props.flipped
    }
}

/// The side the user flipped a card to. It counts only for the card it was
/// flipped on, so the side follows from the card while it is drawn, and a
/// new card never shows its back first.
struct CardSide: Equatable {
    private var flippedOn: CardKey?
    private var back = false

    /// Whether the back of card shows.
    func showsBack(_ card: CardKey) -> Bool { flippedOn == card ? back : card.flipped }

    mutating func flip(_ card: CardKey) {
        back = !showsBack(card)
        flippedOn = card
    }

    /// Forgets the side once another card is drawn, so the first one starts
    /// anew when it comes back.
    mutating func drawn(_ card: CardKey) {
        if flippedOn != card { flippedOn = nil }
    }
}

/// Whether a tap on the text of Markdown source may be for the text itself:
/// it may hold a link, or code that scrolls.
func takesTaps(_ source: String) -> Bool {
    ["](", "<", "```", "~~~"].contains { source.contains($0) }
}

/// A card with a front and a back (vocabulary 11.10). A tap on the card or
/// its button flips it, which sends nothing. Only the side that shows is in
/// the view tree, so nothing can show, read or run the other one. The
/// block's actions are part of the back.
struct FlashcardView: View {
    let item: BlockItem<Components.FlashcardV1>
    @State private var side = CardSide()
    /// Counts the user's flips; each one swings the card in.
    @State private var swings = 0
    @Environment(\.halyardStrings) private var strings
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let card = CardKey(item)
        let back = side.showsBack(card)
        VStack(spacing: 12) {
            // The new side shows at once, edge on, and swings in. So the turn
            // holds one side only, also when the next card comes meanwhile.
            CardFace(item: item, back: back) { flip(card) }
                .transaction { $0.animation = nil }
                .keyframeAnimator(initialValue: 0.0, trigger: swings) { view, angle in
                    view.rotation3DEffect(.degrees(angle), axis: (x: 0, y: 1, z: 0))
                } keyframes: { _ in
                    MoveKeyframe(-90)
                    CubicKeyframe(0, duration: 0.25)
                }
            if back { CardActions(item: item) }
        }
        .frame(maxWidth: 560)
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .contain)
        .accessibilityName(item.name)
        .onChange(of: card) { _, now in side.drawn(now) }
    }

    private func flip(_ card: CardKey) {
        side.flip(card)
        if !reduceMotion { swings += 1 }
        AccessibilityNotification.Announcement(strings(side.showsBack(card) ? .cardBack : .cardFront)).post()
    }
}

/// The side of a card that shows.
private struct CardFace: View {
    let item: BlockItem<Components.FlashcardV1>
    let back: Bool
    let flip: () -> Void
    @Environment(\.halyardStrings) private var strings

    var body: some View {
        let p = item.props
        let source = back ? p.back : p.front
        VStack(spacing: 12) {
            HStack(alignment: .center, spacing: 8) {
                // The card is named by its label (see FlashcardView).
                NameText(item.name).font(.caption).foregroundStyle(.secondary).accessibilityHidden(true)
                    .allowsHitTesting(false)
                Spacer(minLength: 0)
                Button(action: flip) {
                    Image(systemName: "arrow.triangle.2.circlepath")
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.borderless)
                .help(Text(verbatim: strings(.flip)))
                .accessibilityLabel(Text(verbatim: strings(.flip)))
                .accessibilityValue(Text(verbatim: strings(back ? .cardBack : .cardFront)))
            }
            Spacer(minLength: 0)
            if back, let path = thumbPath(p.image) { CardImage(path: path, alt: p.alt) }
            MarkdownView(source)
                .font(back ? .title3 : .title2.weight(.semibold))
                .multilineTextAlignment(.center)
                // A tap on text without links goes to the card behind it.
                .allowsHitTesting(takesTaps(source))
            if !back, !p.hint.isEmpty {
                Text(verbatim: p.hint).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    .allowsHitTesting(false)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.top, 4)
        .padding(.bottom, 20)
        .frame(maxWidth: .infinity, minHeight: 180)
        .fixedSize(horizontal: false, vertical: true)
        .background { CardPaper(back: back, flip: flip) }
    }
}

/// The card behind the text. It takes the taps, so a link, which lies in
/// front of it, keeps its own.
private struct CardPaper: View {
    let back: Bool
    let flip: () -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 14)
        shape.fill(.background)
            .overlay(shape.fill(Color.secondary.opacity(back ? 0.1 : 0)))
            .overlay(shape.strokeBorder(Color.secondary.opacity(0.3)))
            .shadow(color: .black.opacity(0.1), radius: 4, y: 2)
            .contentShape(shape)
            .onTapGesture(perform: flip)
            .accessibilityHidden(true)
    }
}

/// The image on a card's back, or its `alt` text while there is none: it is
/// still loading, it failed, or this client cannot draw it, as with SVG.
private struct CardImage: View {
    let path: String
    let alt: String

    var body: some View {
        ServerImage(path, maxPixelSize: 1200) { image in
            if let image {
                image.resizable().scaledToFit().frame(maxHeight: 200)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .accessibilityLabel(Text(verbatim: alt))
                    .accessibilityHidden(alt.isEmpty)
            } else if !alt.isEmpty {
                Text(verbatim: alt).font(.callout).italic().foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
        }
        .allowsHitTesting(false)
    }
}

/// The block's actions under the back of a card, beside each other where
/// they fit. Actions that share `props.menu` form one menu (section 15).
private struct CardActions: View {
    let item: BlockItem<Components.FlashcardV1>

    var body: some View {
        let groups = actionGroups(item.actions)
        if !groups.isEmpty {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { buttons(groups) }
                VStack(spacing: 8) { buttons(groups) }
            }
            .buttonStyle(.bordered)
        }
    }

    private func buttons(_ groups: [ActionGroup]) -> some View {
        ForEach(groups) { g in
            if let menu = g.menu {
                Menu {
                    ForEach(g.actions) { a in button(a) }
                } label: {
                    Text(verbatim: menu).frame(minHeight: 32)
                }
            } else if let a = g.actions.first {
                button(a)
            }
        }
    }

    private func button(_ a: Action) -> some View {
        Button(role: a.weight == "danger" ? .destructive : nil) { item.perform(a) } label: {
            Text(verbatim: a.label).fontWeight(a.weight == "main" ? .semibold : .regular)
                .frame(minWidth: 44, minHeight: 32)
        }
    }
}
