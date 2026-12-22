package de.iwkz.qiblasensor

import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Display
import android.view.Surface
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.acos
import kotlin.math.sqrt

private const val HEADING_EVENT = "onHeadingUpdate"

class QiblaSensorModule : Module(), SensorEventListener {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val rotationMatrix = FloatArray(9)
  private val remappedMatrix = FloatArray(9)
  private val orientation = FloatArray(3)

  private var activeManager: SensorManager? = null
  private var geomagneticField: GeomagneticField? = null
  private var lastMagAccuracy = SensorManager.SENSOR_STATUS_UNRELIABLE
  private var magneticFieldStrengthUt: Double? = null
  private var hasMagnetometerSample = false
  private var lastMagSampleElapsedMs = 0L
  private var lastEmitMs = 0L
  private var inForeground = true

  private fun sensorManager() = appContext.reactContext?.getSystemService(SensorManager::class.java)

  override fun definition() = ModuleDefinition {
    Name("QiblaSensor")
    Events(HEADING_EVENT)

    AsyncFunction("getHardwareSupportAsync") {
      val manager = sensorManager()
      val hasRotationVector = manager?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) != null
      val hasMagnetometer = manager?.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) != null
      mapOf(
        "supported" to (hasRotationVector && hasMagnetometer),
        "hasRotationVector" to hasRotationVector,
        "hasMagnetometer" to hasMagnetometer,
        "platform" to "android"
      )
    }

    Function("start") { latitude: Double, longitude: Double, altitude: Double ->
      onMain { startSensors(latitude, longitude, altitude) }
    }
    Function("stop") { onMain { stopSensors() } }
    OnStopObserving(HEADING_EVENT) { onMain { stopSensors() } }
    OnDestroy {
      onMain {
        inForeground = false
        stopSensors()
      }
    }
    OnActivityEntersForeground { onMain { inForeground = true } }
    OnActivityEntersBackground {
      onMain {
        inForeground = false
        stopSensors()
      }
    }
  }

  private fun onMain(action: () -> Unit) {
    if (Looper.myLooper() == mainHandler.looper) action() else mainHandler.post { action() }
  }

  private fun startSensors(latitude: Double, longitude: Double, altitude: Double) {
    if (!inForeground || !latitude.isFinite() || !longitude.isFinite() || !altitude.isFinite()) return

    geomagneticField = GeomagneticField(
      latitude.toFloat(), longitude.toFloat(), altitude.toFloat(), System.currentTimeMillis()
    )
    if (activeManager != null) return

    val manager = sensorManager() ?: return
    val rotation = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: return
    val magnetometer = manager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) ?: return
    lastEmitMs = 0L
    lastMagSampleElapsedMs = 0L
    activeManager = manager
    if (!manager.registerListener(this, rotation, SensorManager.SENSOR_DELAY_GAME, mainHandler) ||
      !manager.registerListener(this, magnetometer, SensorManager.SENSOR_DELAY_UI, mainHandler)
    ) {
      stopSensors()
    }
  }

  private fun stopSensors() {
    activeManager?.unregisterListener(this)
    activeManager = null
    geomagneticField = null
    lastMagAccuracy = SensorManager.SENSOR_STATUS_UNRELIABLE
    magneticFieldStrengthUt = null
    hasMagnetometerSample = false
    lastMagSampleElapsedMs = 0L
  }

  override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {
    if (activeManager != null && sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
      lastMagAccuracy = accuracy
    }
  }

  override fun onSensorChanged(event: SensorEvent) {
    if (activeManager == null) return

    when (event.sensor.type) {
      Sensor.TYPE_MAGNETIC_FIELD -> {
        lastMagAccuracy = event.accuracy
        if (event.values.size < 3) return
        val x = event.values[0].toDouble()
        val y = event.values[1].toDouble()
        val z = event.values[2].toDouble()
        magneticFieldStrengthUt = sqrt(x * x + y * y + z * z).takeIf { it.isFinite() }
        hasMagnetometerSample = magneticFieldStrengthUt != null
        if (hasMagnetometerSample) lastMagSampleElapsedMs = SystemClock.elapsedRealtime()
      }
      Sensor.TYPE_ROTATION_VECTOR -> emitHeading(event)
    }
  }

  private fun emitHeading(event: SensorEvent) {
    val now = SystemClock.elapsedRealtime()
    if (now - lastEmitMs < 33 || event.values.size < 3) return

    SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values)
    val (axisX, axisY) = when (displayRotation()) {
      Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
      Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
      Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
      else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
    }
    if (!SensorManager.remapCoordinateSystem(rotationMatrix, axisX, axisY, remappedMatrix)) return

    SensorManager.getOrientation(remappedMatrix, orientation)
    val azimuth = orientation[0].toDouble()
    val vertical = remappedMatrix[8].toDouble()
    if (!azimuth.isFinite() || !vertical.isFinite()) return

    val magneticHeading = normalizeDegrees(Math.toDegrees(azimuth))
    val tiltDegrees = Math.toDegrees(acos(vertical.coerceIn(-1.0, 1.0)))
    val declination = geomagneticField?.declination?.toDouble()?.takeIf { it.isFinite() }
    val trueHeading = declination?.let { normalizeDegrees(magneticHeading + it) }
    val headingAccuracy = event.values.getOrNull(4)
      ?.takeIf { it.isFinite() && it >= 0f }
      ?.let { Math.toDegrees(it.toDouble()) }

    val magFresh = hasMagnetometerSample && (now - lastMagSampleElapsedMs <= 2500L)
    lastEmitMs = now
    sendEvent(HEADING_EVENT, mapOf(
      "magneticHeading" to magneticHeading,
      "trueHeading" to trueHeading,
      "declination" to declination,
      "headingAccuracy" to headingAccuracy,
      "magAccuracy" to (if (magFresh) lastMagAccuracy else SensorManager.SENSOR_STATUS_UNRELIABLE),
      "magneticFieldStrengthUt" to (if (magFresh) magneticFieldStrengthUt else null),
      "hasMagnetometerSample" to magFresh,
      "tiltDegrees" to tiltDegrees,
      "timestampMs" to System.currentTimeMillis().toDouble(),
      "platform" to "android"
    ))
  }

  @Suppress("DEPRECATION")
  private fun displayRotation(): Int {
    val activity = appContext.currentActivity
    val activityRotation = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      activity?.display?.rotation
    } else {
      activity?.windowManager?.defaultDisplay?.rotation
    }
    return activityRotation ?: appContext.reactContext
      ?.getSystemService(DisplayManager::class.java)
      ?.getDisplay(Display.DEFAULT_DISPLAY)?.rotation ?: Surface.ROTATION_0
  }

  private fun normalizeDegrees(degrees: Double) = ((degrees % 360.0) + 360.0) % 360.0
}
