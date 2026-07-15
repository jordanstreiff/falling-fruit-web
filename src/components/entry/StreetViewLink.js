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

/**
 * Opens or closes the Google Street View panorama directly via the Maps API,
 * replicating the same code-path as dragging the pegman onto the map.
 *
 * - When Street View is currently visible, renders a "Google Maps" link that
 *   closes the panorama.
 * - When Street View is not visible, renders a "Google Street View" link that
 *   opens the panorama centred on the given location.
 * - When the location is known to have no panorama, the link is disabled.
 */
const StreetViewLink = ({ lat, lng, isDisabled }) => {
  const googleMap = useSelector((state) => state.map.googleMap)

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

  const handleOpen = (event) => {
    event.stopPropagation()
    if (isDisabled) {
      return
    }
    const panorama = getPanorama()
    if (!panorama) {
      return
    }
    panorama.setPosition({ lat, lng })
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
