import { createSlice } from '@reduxjs/toolkit'
import { toast } from 'react-toastify'

import persistentStore from '../utils/persistentStore'
import { selectPlace } from './placeSlice'

const viewportSlice = createSlice({
  name: 'viewport',
  initialState: {
    lastMapView: persistentStore.getLastMapView(),
    /**
     * When Street View is active this holds the current panorama position
     * { lat, lng }. Null at all other times.
     * This is kept separate from lastMapView so that the map's remembered
     * viewport is never corrupted by panorama movement.
     */
    panoramaCenter: null,
  },
  reducers: {
    updateLastMapView: (state, action) => {
      /*
       * height and width are set to zero when coming back from list or activity page
       * (if the API was previously loaded but map went off screen)
       */
      const view = {
        ...action.payload,
        height: action.payload.height || state.lastMapView?.height,
        width: action.payload.width || state.lastMapView?.width,
      }
      state.lastMapView = view
      try {
        persistentStore.setLastMapViewThrottledSync(view)
      } catch (error) {
        toast.error(error?.message ?? error)
      }
    },
    /**
     * Called by PanoramaHandler whenever the panorama position changes.
     * Pass null to clear (i.e. street view closed).
     */
    setPanoramaCenter: (state, action) => {
      state.panoramaCenter = action.payload
    },
  },
  extraReducers: {
    [selectPlace]: (state, action) => {
      const view = {
        height: state.lastMapView.height,
        width: state.lastMapView.width,
        ...action.payload.place.view,
      }
      state.lastMapView = view
      try {
        persistentStore.setLastMapViewImmediateSync(view)
      } catch (error) {
        toast.error(error?.message ?? error)
      }
    },
  },
})

export const { updateLastMapView, setPanoramaCenter } = viewportSlice.actions

export default viewportSlice.reducer
