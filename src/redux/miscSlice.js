import { createSlice } from '@reduxjs/toolkit'

const miscSlice = createSlice({
  name: 'misc',
  initialState: {
    isDesktop: null,
    isEmbed: null,
    locationsWithoutPanorama: {},
    streetViewOpen: false,
  },
  reducers: {
    layoutChange: (state, action) => {
      state.isDesktop = action.payload.isDesktop
      state.isEmbed = action.payload.isEmbed
    },
    addLocationWithoutPanorama: (state, action) => {
      state.locationsWithoutPanorama[action.payload] = true
    },
    openStreetView: (state) => {
      state.streetViewOpen = true
    },
    closeStreetView: (state) => {
      state.streetViewOpen = false
    },
  },
})

export const {
  addLocationWithoutPanorama,
  layoutChange,
  openStreetView,
  closeStreetView,
} = miscSlice.actions

export default miscSlice.reducer
