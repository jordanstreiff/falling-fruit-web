import { createSlice } from '@reduxjs/toolkit'

const panoramaSlice = createSlice({
  name: 'panorama',
  initialState: {
    streetViewOpen: false,
    locationsWithoutPanorama: {},
    panoramaReady: false,
    panoramaCenter: null,
  },
  reducers: {
    openStreetView: (state) => {
      state.streetViewOpen = true
    },
    closeStreetView: (state) => {
      state.streetViewOpen = false
    },
    addLocationWithoutPanorama: (state, action) => {
      state.locationsWithoutPanorama[action.payload] = true
    },
    /**
     * Set by PanoramaEvents:
     *  - true  → panorama is visible and its projection is ready
     *  - false → panorama has been torn down
     */
    setPanoramaReady: (state, action) => {
      state.panoramaReady = action.payload
    },
    /**
     * Set by PanoramaEvents whenever the panorama position changes.
     * null means Street View is not active.
     */
    setPanoramaCenter: (state, action) => {
      state.panoramaCenter = action.payload
    },
  },
})

export const {
  openStreetView,
  closeStreetView,
  addLocationWithoutPanorama,
  setPanoramaReady,
  setPanoramaCenter,
} = panoramaSlice.actions

export default panoramaSlice.reducer
