import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'react-toastify'

import { fetchFilterCounts } from '../../redux/filterSlice'
import { addLocationWithoutPanorama } from '../../redux/miscSlice'
import { fetchLocations } from '../../redux/viewChange'
import { updateLastMapView } from '../../redux/viewportSlice'
import throttle from '../../utils/throttle'
import { useAppHistory } from '../../utils/useAppHistory'
import PanoramaMarkers from './PanoramaMarkers'

// Only show labels for locations within this many metres of the panorama centre.
const PANORAMA_LABEL_RADIUS_METRES = 100

/**
 * Manages the lifecycle of a StreetViewPanorama: positioning it, showing/
 * hiding it, and wiring up the position-changed listener.
 * Marker rendering is delegated to <PanoramaMarkers>.
 */
class PanoramaController {
  constructor(googleMap, googleMaps) {
    this.googleMap = googleMap
    this.googleMaps = googleMaps
    this.panorama = null
    this.cancelled = false
    this.projectionListener = null
    this.positionListener = null
  }

  async init(centerLocation, onPositionChanged) {
    this.panorama = this.googleMap.getStreetView()
    this.panorama.setOptions({
      disableDefaultUI: true,
      enableCloseButton: false,
    })

    const panoClient = new this.googleMaps.StreetViewService()
    try {
      const panoData = await panoClient.getPanorama({
        location: centerLocation,
        radius: 50,
      })

      if (this.cancelled) {
        return { panorama: null }
      }

      const panoLocation = panoData.data.location.latLng
      const heading = this.googleMaps.geometry.spherical.computeHeading(
        panoLocation,
        centerLocation,
      )
      this.panorama.setPosition(panoLocation)
      this.panorama.setPov({ heading, pitch: 0 })
      this.panorama.setVisible(true)

      // Wait for the projection so markers placed immediately after are valid.
      await new Promise((resolve) => {
        this.projectionListener = this.googleMaps.event.addListenerOnce(
          this.panorama,
          'projection_changed',
          resolve,
        )
      })

      if (this.cancelled) {
        return { panorama: null }
      }

      if (onPositionChanged) {
        this.positionListener = this.googleMaps.event.addListener(
          this.panorama,
          'position_changed',
          onPositionChanged,
        )
      }

      return { panorama: this.panorama }
    } catch (error) {
      return { panorama: null, error }
    }
  }

  disconnect() {
    this.cancelled = true
    if (this.projectionListener) {
      this.googleMaps.event.removeListener(this.projectionListener)
      this.projectionListener = null
    }
    if (this.positionListener) {
      this.googleMaps.event.removeListener(this.positionListener)
      this.positionListener = null
    }
    if (this.panorama) {
      this.panorama.setVisible(false)
    }
  }
}

const PanoramaHandler = () => {
  const { t } = useTranslation()
  const { googleMap, getGoogleMaps, locations } = useSelector(
    (state) => state.map,
  )
  const googleMaps = getGoogleMaps ? getGoogleMaps() : null
  const { location, streetViewOpen: showStreetView } = useSelector(
    (state) => state.location,
  )
  const history = useAppHistory()
  const dispatch = useDispatch()

  const controllerRef = useRef(null)
  const historyRef = useRef(history)
  useEffect(() => {
    historyRef.current = history
  }, [history])

  // The active StreetViewPanorama instance, set once init() resolves.
  const [activePanorama, setActivePanorama] = useState(null)

  // Filter locations to only those near the selected location.
  const nearbyLocations =
    googleMaps && location && locations
      ? (() => {
          const centerLatLng = new googleMaps.LatLng(location.lat, location.lng)
          return locations.filter((loc) => {
            const locLatLng = new googleMaps.LatLng(loc.lat, loc.lng)
            const distance =
              googleMaps.geometry.spherical.computeDistanceBetween(
                centerLatLng,
                locLatLng,
              )
            return distance <= PANORAMA_LABEL_RADIUS_METRES
          })
        })()
      : []

  useEffect(() => {
    if (!showStreetView || !googleMap || !googleMaps || !location) {
      // Tear down any existing panorama
      if (controllerRef.current) {
        controllerRef.current.disconnect()
        controllerRef.current = null
        setActivePanorama(null)
      }
      return
    }

    const controller = new PanoramaController(googleMap, googleMaps)
    controllerRef.current = controller

    const throttledPositionUpdate = throttle(() => {
      const panorama = controller.panorama
      if (!panorama) {
        return
      }
      const pos = panorama.getPosition()
      if (!pos) {
        return
      }
      const newCenter = { lat: pos.lat(), lng: pos.lng() }
      const zoom = googleMap.getZoom()
      const bounds = googleMap.getBounds()?.toJSON()
      const width = googleMap.getDiv().offsetWidth
      const height = googleMap.getDiv().offsetHeight
      const newView = { center: newCenter, zoom, bounds, width, height }
      dispatch(updateLastMapView(newView))
      dispatch(fetchLocations())
      dispatch(fetchFilterCounts())
      historyRef.current.syncViewToBrowserUrl(newView)
    }, 1000)

    const run = async () => {
      const { panorama, error } = await controller.init(
        location,
        throttledPositionUpdate,
      )

      // A newer effect run superseded this one; bail out.
      if (controllerRef.current !== controller) {
        return
      }

      if (error) {
        toast.error(
          t('error_message.api.street_view_unavailable', { id: location.id }),
        )
        dispatch(addLocationWithoutPanorama(location.id))
        history.push(`/locations/${location.id}`)
        return
      }

      setActivePanorama(panorama)
    }

    run()

    return () => {
      controller.disconnect()
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setActivePanorama(null)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStreetView, googleMap, googleMaps, location])

  if (!activePanorama || !getGoogleMaps) {
    return null
  }

  return (
    <PanoramaMarkers
      locations={nearbyLocations}
      panorama={activePanorama}
      getGoogleMaps={getGoogleMaps}
      selectedLocationId={location?.id}
      showLabels={false}
    />
  )
}

export default PanoramaHandler
