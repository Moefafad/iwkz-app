import CoreLocation
import CoreMotion
import ExpoModulesCore
import UIKit

private let headingEvent = "onHeadingUpdate"

private final class HeadingDelegate: NSObject, CLLocationManagerDelegate {
  var onHeading: ((CLHeading) -> Void)?

  func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
    onHeading?(newHeading)
  }
}

public final class QiblaSensorModule: Module {
  private lazy var locationManager = CLLocationManager()
  private lazy var motionManager = CMMotionManager()
  private let headingDelegate = HeadingDelegate()
  private var orientationObserver: NSObjectProtocol?
  private var running = false
  private var lastEmitMs = -Double.infinity

  public func definition() -> ModuleDefinition {
    Name("QiblaSensor")
    Events(headingEvent)

    AsyncFunction("getHardwareSupportAsync") { () -> [String: Any] in
      let available = CLLocationManager.headingAvailable()
      return [
        "supported": available,
        "hasRotationVector": available,
        "hasMagnetometer": available,
        "platform": "ios"
      ]
    }.runOnQueue(.main)

    Function("start") { (_: Double, _: Double, _: Double) in
      self.onMain { self.startSensors() }
    }
    Function("stop") { self.onMain { self.stopSensors() } }
    OnStopObserving(headingEvent) { self.onMain { self.stopSensors() } }
    OnDestroy { self.onMain { self.stopSensors() } }
    OnAppEntersBackground { self.onMain { self.stopSensors() } }
  }

  private func onMain(_ action: @escaping () -> Void) {
    if Thread.isMainThread {
      action()
    } else {
      DispatchQueue.main.async(execute: action)
    }
  }

  private func startSensors() {
    guard !running, UIApplication.shared.applicationState == .active,
          CLLocationManager.headingAvailable() else { return }

    let authorization = locationManager.authorizationStatus
    guard authorization == .authorizedWhenInUse || authorization == .authorizedAlways else { return }

    running = true
    lastEmitMs = -Double.infinity
    headingDelegate.onHeading = { [weak self] heading in self?.emitHeading(heading) }
    locationManager.delegate = headingDelegate
    locationManager.headingFilter = kCLHeadingFilterNone
    updateHeadingOrientation()
    orientationObserver = NotificationCenter.default.addObserver(
      forName: UIDevice.orientationDidChangeNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      DispatchQueue.main.async {
        guard let self, self.running else { return }
        self.updateHeadingOrientation()
      }
    }
    UIDevice.current.beginGeneratingDeviceOrientationNotifications()

    if motionManager.isDeviceMotionAvailable {
      motionManager.deviceMotionUpdateInterval = 1.0 / 30.0
      motionManager.startDeviceMotionUpdates()
    }

    // Core Location needs location updates on this manager to report true north.
    locationManager.desiredAccuracy = kCLLocationAccuracyKilometer
    locationManager.startUpdatingLocation()
    locationManager.startUpdatingHeading()
  }

  private func stopSensors() {
    guard running else { return }
    running = false
    if let orientationObserver {
      NotificationCenter.default.removeObserver(orientationObserver)
      self.orientationObserver = nil
    }
    UIDevice.current.endGeneratingDeviceOrientationNotifications()
    locationManager.stopUpdatingHeading()
    locationManager.stopUpdatingLocation()
    motionManager.stopDeviceMotionUpdates()
    locationManager.delegate = nil
    headingDelegate.onHeading = nil
  }

  private func updateHeadingOrientation() {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive }

    switch scene?.interfaceOrientation {
    case .portrait: locationManager.headingOrientation = .portrait
    case .portraitUpsideDown: locationManager.headingOrientation = .portraitUpsideDown
    case .landscapeLeft: locationManager.headingOrientation = .landscapeRight
    case .landscapeRight: locationManager.headingOrientation = .landscapeLeft
    default: locationManager.headingOrientation = .portrait
    }
  }

  private func emitHeading(_ heading: CLHeading) {
    let now = ProcessInfo.processInfo.systemUptime * 1000
    guard running, now - lastEmitMs >= 33, heading.magneticHeading.isFinite else { return }

    let magnetic = normalizeDegrees(heading.magneticHeading)
    let trueHeading = heading.trueHeading.isFinite && heading.trueHeading >= 0 ? heading.trueHeading : nil
    let declination = trueHeading.map { value -> Double in
      let difference = normalizeDegrees(value - magnetic)
      return difference > 180 ? difference - 360 : difference
    }
    let accuracy = heading.headingAccuracy.isFinite ? heading.headingAccuracy : nil
    let accurate = accuracy.map { (0...15).contains($0) } ?? false
    let gravityZ = motionManager.deviceMotion?.gravity.z
    let tilt: Double? = gravityZ.flatMap { value in
      value.isFinite ? acos(max(-1.0, min(1.0, -value))) * 180.0 / .pi : nil
    }

    lastEmitMs = now
    sendEvent(headingEvent, [
      "magneticHeading": magnetic,
      "trueHeading": trueHeading,
      "declination": declination,
      "headingAccuracy": accuracy,
      "magAccuracy": accurate ? 3 : 1,
      "magneticFieldStrengthUt": nil,
      "hasMagnetometerSample": true,
      "tiltDegrees": tilt,
      "timestampMs": heading.timestamp.timeIntervalSince1970 * 1000,
      "platform": "ios"
    ])
  }

  private func normalizeDegrees(_ degrees: Double) -> Double {
    (degrees.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360)
  }
}
