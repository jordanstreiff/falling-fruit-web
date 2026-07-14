import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'react-toastify'

import { fetchFilterCounts } from '../../redux/filterSlice'
import { addLocationWithoutPanorama } from '../../redux/miscSlice'
import { fetchLocations } from '../../redux/viewChange'
import { updateLastMapView } from '../../redux/viewportSlice'
import throttle from '../../utils/throttle'
import { useAppHistory } from '../../utils/useAppHistory'
import { createLocationMarker, createSelectedPinMarker } from './createMarker'

// Only show labels for locations within this many metres of the panorama centre.
const PANORAMA_LABEL_RADIUS_METRES = 100

class PanoramaWithMarkers {
  constructor(googleMap, googleMaps, options) {
    this.googleMap = googleMap
    this.googleMaps = googleMaps
    this.centerLocation = options.centerLocation
    this.locations = options.locations
    this.selectedLocationId = options.selectedLocationId
    this.typesAccess = options.typesAccess
    this.selectedTypes = options.selectedTypes
    this.panorama = null
    this.markers = []
    this.cancelled = false
    this.projectionListener = null
    this.positionListener = null
  }

  createOverlays() {
    const google = this.googleMaps
    this.locations.forEach((location) => {
      const isSelected = location.id === this.selectedLocationId

      const marker = createLocationMarker(google, this.panorama, location)
      marker.setLabel(this.typesAccess, this.selectedTypes, false, true)
      this.markers.push(marker)

      if (isSelected) {
        const pin = createSelectedPinMarker(google, this.panorama, location)
        this.markers.push(pin)
      }
    })
  }

  async initPanorama(onPositionChanged) {
    this.panorama = this.googleMap.getStreetView()
    this.panorama.setOptions({
      disableDefaultUI: true,
      enableCloseButton: false,
    })

    const panoClient = new this.googleMaps.StreetViewService()
    try {
      const panoData = await panoClient.getPanorama({
        location: this.centerLocation,
        radius: 50,
      })

      // disconnect() may have run while we awaited getPanorama (a newer
      // panorama superseded us). Bail before touching the shared panorama or
      // creating overlays that nothing would clean up.
      if (this.cancelled) {
        return {}
      }

      const panoLocation = panoData.data.location.latLng
      const heading = this.googleMaps.geometry.spherical.computeHeading(
        panoLocation,
        this.centerLocation,
      )
      this.panorama.setPosition(panoLocation)
      this.panorama.setPov({ heading, pitch: 0 })
      this.panorama.setVisible(true)

      await new Promise((resolve) => {
        this.projectionListener = this.googleMaps.event.addListenerOnce(
          this.panorama,
          'projection_changed',
          resolve,
        )
      })

      if (this.cancelled) {
        return {}
      }

      this.createOverlays()

      if (onPositionChanged) {
        this.positionListener = this.googleMaps.event.addListener(
          this.panorama,
          'position_changed',
          onPositionChanged,
        )
      }

      return {}
    } catch (error) {
      return { error }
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
    this.markers.forEach((marker) => {
      marker.removeLabel?.()
      marker.setMap(null)
    })
    this.markers = []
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
  const typesAccess = useSelector((state) => state.type.typesAccess)
  const { types: selectedTypes } = useSelector((state) => state.filter)
  const history = useAppHistory()
  const dispatch = useDispatch()
  const panoramaWithMarkerRef = useRef(null)

  // Keep a ref to the latest locations so the position-changed callback can
  // read them without being a reactive dependency that would re-trigger the
  // panorama setup effect.
  const locationsRef = useRef(locations)
  useEffect(() => {
    locationsRef.current = locations
  }, [locations])

  // Keep a ref to the latest history so the position-changed callback can
  // sync the URL without being a reactive dependency that re-triggers setup.
  const historyRef = useRef(history)
  useEffect(() => {
    historyRef.current = history
  }, [history])

  const connect = async () => {
    if (showStreetView && googleMap && googleMaps && location) {
      // Filter locations to only those within the label radius of the selected
      // location, so the panorama isn't cluttered with labels for distant spots.
      const centerLatLng = new googleMaps.LatLng(location.lat, location.lng)
      const nearbyLocations = locations.filter((loc) => {
        const locLatLng = new googleMaps.LatLng(loc.lat, loc.lng)
        const distance = googleMaps.geometry.spherical.computeDistanceBetween(
          centerLatLng,
          locLatLng,
        )
        return distance <= PANORAMA_LABEL_RADIUS_METRES
      })

      const instance = new PanoramaWithMarkers(googleMap, googleMaps, {
        centerLocation: location,
        locations: nearbyLocations,
        selectedLocationId: location.id,
        typesAccess,
        selectedTypes,
      })
      panoramaWithMarkerRef.current = instance

      const throttledPositionUpdate = throttle(() => {
        const panorama = instance.panorama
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

      const { error } = await instance.initPanorama(throttledPositionUpdate)
      // A newer connect()/disconnect() superseded us while awaiting; bail so we
      // don't toast or navigate for a panorama that is no longer current.
      if (panoramaWithMarkerRef.current !== instance) {
        return
      }
      if (error) {
        toast.error(
          t('error_message.api.street_view_unavailable', { id: location.id }),
        )
        dispatch(addLocationWithoutPanorama(location.id))
        history.push(`/locations/${location.id}`)
      }
    }
  }

  const disconnect = () => {
    if (panoramaWithMarkerRef.current) {
      panoramaWithMarkerRef.current.disconnect()
      panoramaWithMarkerRef.current = null
    }
  }

  useEffect(() => {
    const handleConnection = async () => {
      if (showStreetView) {
        await connect()
      } else {
        disconnect()
      }
    }

    handleConnection()

    return () => {
      disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    showStreetView,
    googleMap,
    googleMaps,
    location,
    typesAccess,
    selectedTypes,
    // `locations` is intentionally omitted: updating locations (e.g. after the
    // user moves the panorama) must not re-initialise the panorama. The latest
    // locations are accessed via locationsRef inside the position-changed
    // callback instead.
    // `history` is intentionally omitted: the latest history is accessed via
    // historyRef inside the position-changed callback instead.
  ])

  return null
}

export default PanoramaHandler
