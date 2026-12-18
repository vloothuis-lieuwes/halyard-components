import CoreImage
import CoreImage.CIFilterBuiltins
import HalyardUI
import SwiftUI

struct QRCode: View {
    let item: BlockItem<Components.QrV1>
    private static let context = CIContext()

    static func image(_ value: String) -> CGImage? {
        guard !value.isEmpty, value.utf8.count <= 512 else { return nil }
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(value.utf8)
        filter.correctionLevel = "M"
        guard let code = filter.outputImage else { return nil }
        let bounds = code.extent.insetBy(dx: -4, dy: -4)
        return context.createCGImage(code.composited(over: CIImage(color: .white)), from: bounds)
    }

    var body: some View {
        VStack(spacing: 8) {
            NameText(item.name).font(.headline)
            if let code = Self.image(item.props.value) {
                Image(decorative: code, scale: 1)
                    .interpolation(.none).resizable().scaledToFit().frame(maxWidth: 256)
            }
            Text(verbatim: item.props.value).textSelection(.enabled)
        }
    }
}
