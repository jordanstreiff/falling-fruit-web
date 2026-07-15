import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'react-toastify'

import { addLocationWithoutPanorama } from '../../redux/miscSlice'

/**
 * When mounted, opens Google Street View centred on the current location.
 * PanoramaHandler listens for the panorama becoming visible and takes over
 * from there (position tracking, fetching locations, etc.).
 *
 * Unmounting this component does NOT close street view — that is handled by
 * CloseStreetView / PanoramaHandler so that pegman-initiated sessions also
 * work correctly.
 */
const OpenStreetView = () => {
  const { t } = useTranslation()
  const dispatch = useDispatch()

  const { googleMap, getGoogleMaps } = useSelector((state) => state.map)
  const { location } = useSelector((state) => state.location)
  const { locationsWithoutPanorama } = useSelector((state) => state.misc)

  useEffect(() => {
    if (!googleMap || !getGoogleMaps || !location) {
      return
    }

    // If we already know there's no panorama here, bail immediately.
    if (locationsWithoutPanorama[location.id]) {
      toast.error(
        t('error_message.api.street_view_unavailable', { id: location.id }),
      )
      return
    }

    const googleMaps = getGoogleMaps()
    const panorama = googleMap.getStreetView()
    const panoClient = new googleMaps.StreetViewService()

    let cancelled = false

    panorama.setOptions({
      disableDefaultUI: true,
      enableCloseButton: false,
    })

    panoClient
      .getPanorama({
        location: { lat: location.lat, lng: location.lng },
        radius: 50,
      })
      .then((panoData) => {
        if (cancelled) {
          return
        }

        const centerLatLng = new googleMaps.LatLng(location.lat, location.lng)
        const panoLatLng = panoData.data.location.latLng
        const heading = googleMaps.geometry.spherical.computeHeading(
          panoLatLng,
          centerLatLng,
        )

        panorama.setPosition(panoLatLng)
        panorama.setPov({ heading, pitch: 0 })
        // This triggers visible_changed which PanoramaHandler listens to.
        panorama.setVisible(true)
      })
      .catch(() => {
        if (cancelled) {
          return
        }
        toast.error(
          t('error_message.api.street_view_unavailable', { id: location.id }),
        )
        dispatch(addLocationWithoutPanorama(location.id))
      })

    return () => {
      cancelled = true
    }
  }, [googleMap, getGoogleMaps, location]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}

export default OpenStreetView
