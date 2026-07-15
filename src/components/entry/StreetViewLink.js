import { Map, StreetView } from '@styled-icons/boxicons-regular'
import { useSelector } from 'react-redux'
import { css } from 'styled-components'
import styled from 'styled-components/macro'

import IconBesideText from '../ui/IconBesideText'

const DisabledIconBesideText = styled(IconBesideText)`
  ${({ disabled }) =>
    disabled &&
    css`
      opacity: 0.5;
      cursor: not-allowed;
    `}
`

const STREET_VIEW_OPTIONS = {
  enableCloseButton: true,
  addressControl: true,
}

const StreetViewLink = ({ lat, lng, isDisabled }) => {
  const googleMap = useSelector((state) => state.map.googleMap)
  const getGoogleMaps = useSelector((state) => state.map.getGoogleMaps)
  const googleMaps = getGoogleMaps ? getGoogleMaps() : null

  const getPanorama = () => googleMap?.getStreetView?.() ?? null

  const isStreetViewOpen = (() => {
    const panorama = getPanorama()
    if (!panorama) {
      return false
    }
    try {
      return panorama.getVisible()
    } catch {
      return false
    }
  })()

  const handleOpen = async (event) => {
    event.stopPropagation()
    if (isDisabled) {
      return
    }
    const panorama = getPanorama()
    if (!panorama || !googleMaps) {
      return
    }

    const panoClient = new googleMaps.StreetViewService()
    let panoData
    try {
      panoData = await panoClient.getPanorama({
        location: { lat, lng },
        radius: 50,
      })
    } catch {
      // Fall back to just setting position without heading if no panorama found
      panorama.setPosition({ lat, lng })
      panorama.setOptions(STREET_VIEW_OPTIONS)
      panorama.setVisible(true)
      return
    }

    const centerLatLng = new googleMaps.LatLng(lat, lng)
    const panoLatLng = panoData.data.location.latLng
    const heading = googleMaps.geometry.spherical.computeHeading(
      panoLatLng,
      centerLatLng,
    )

    panorama.setPosition(panoLatLng)
    panorama.setPov({ heading, pitch: 0 })
    panorama.setOptions(STREET_VIEW_OPTIONS)
    panorama.setVisible(true)
  }

  const handleClose = (event) => {
    event.stopPropagation()
    const panorama = getPanorama()
    if (!panorama) {
      return
    }
    panorama.setVisible(false)
  }

  if (isStreetViewOpen) {
    return (
      <IconBesideText bold onClick={handleClose}>
        <Map size={20} />
        <p>Google Maps</p>
      </IconBesideText>
    )
  }

  return (
    <DisabledIconBesideText
      bold
      onClick={isDisabled ? undefined : handleOpen}
      disabled={isDisabled}
    >
      <StreetView size={20} />
      <p>Google Street View</p>
    </DisabledIconBesideText>
  )
}

export default StreetViewLink
