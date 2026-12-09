<script setup>

import { computed, watch, onUnmounted } from 'vue';
import { point, featureCollection } from '@turf/helpers';
import bbox from '@turf/bbox';
import buffer from '@turf/buffer';

import { useCityServicesStore } from '@/stores/CityServicesStore';
const CityServicesStore = useCityServicesStore();
import { useMapStore } from '@/stores/MapStore';
import useMapSource from '@/composables/useMapSource';
const MapStore = useMapStore();
const { setSourceData } = useMapSource();
import { useMainStore } from '@/stores/MainStore';
const MainStore = useMainStore();

import useScrolling from '@/composables/useScrolling';
const { handleRowClick, handleRowMouseover, handleRowMouseleave } = useScrolling();

const loadingData = computed(() => CityServicesStore.loadingData);
const hoveredStateId = computed(() => { return MainStore.hoveredStateId; });

const nearbyLibraries = computed(() => {
  return CityServicesStore.nearbyLibraries;
});

const nearbyLibrariesGeojson = computed(() => {
  if (!nearbyLibraries.value) return null;
  return nearbyLibraries.value.map(item => point(item.geometry.coordinates, {
    id: item.id,
    type: 'nearbyLibraries',
    building: item.properties.building,
  }));
});

// immediate: on a deep link the data can predate this component, and a change-only
// watch never fires (same load-order race as NearbySchools.vue)
watch(() => nearbyLibrariesGeojson.value, (newGeojson) => {
  if (!newGeojson || !MapStore.currentAddressCoords || !MapStore.currentAddressCoords.length) return;
  const currentAddress = point(MapStore.currentAddressCoords);
  if (import.meta.env.VITE_DEBUG == 'true') console.log('watch nearbyLibrariesGeojson.value, newGeojson:', newGeojson, 'currentAddress:', currentAddress);
  const map = MapStore.map;
  const feat = featureCollection(newGeojson);
  if (import.meta.env.VITE_DEBUG) console.log('watch nearbyLibrariesGeojson.value, feat:', feat);
  setSourceData('cityServices', featureCollection([]));
  setSourceData('libraryMarkers', feat);
  const feat2 = featureCollection([currentAddress, ...newGeojson]);
  const bounds = bbox(buffer(feat2, 2000, { units: 'feet' }));
  if (map && map.fitBounds) map.fitBounds(bounds);
}, { immediate: true });

onUnmounted(() => {
  setSourceData('libraryMarkers', featureCollection([]));
});

const nearbyLibrariesTableData = computed(() => {
  return {
    columns: [
      {
        label: 'Library',
        field: 'properties.libraryInfo',
        html: true,
      },
      {
        label: 'Distance',
        field: 'properties.distance_mi',
      },
    ],
    rows: nearbyLibraries.value || [],
  };
});

</script>

<template>
  <div class="mt-5">
    <h2 class="subtitle mb-3 is-5">
      Nearby Free Library Locations
      <font-awesome-icon
        v-if="loadingData"
        icon="fa-solid fa-spinner"
        spin
      />
      <span v-else>({{ nearbyLibrariesTableData.rows.length }})</span>
    </h2>
  </div>

  <div class="horizontal-table">
    <vue-good-table
      id="nearbyLibraries"
      :columns="nearbyLibrariesTableData.columns"
      :rows="nearbyLibrariesTableData.rows"
      :row-style-class="row => hoveredStateId === row.id ? 'active-hover ' + row.id : 'inactive ' + row.id"
      style-class="table nearby-table"
      :sort-options="{ initialSortBy: { field: 'properties.distance_mi', type: 'asc' } }"
      @row-mouseenter="handleRowMouseover($event, 'id')"
      @row-mouseleave="handleRowMouseleave"
      @row-click="handleRowClick($event, 'id', 'nearbyLibraries')"
    >
      <template #emptystate>
        <div v-if="loadingData">
          Loading nearby Free Library locations... <font-awesome-icon
            icon="fa-solid fa-spinner"
            spin
          />
        </div>
        <div v-else-if="CityServicesStore.dataError">
          Data loading error - try refreshing the page
        </div>
        <div v-else>
          No nearby Free Library locations found
        </div>
      </template>
    </vue-good-table>
  </div>
  <div class="table-link">
    <a
      target="_blank"
      href="https://libwww.freelibrary.org/locations/"
    >See all Free Library locations citywide <font-awesome-icon icon="fa-solid fa-external-link" /></a>
  </div>
</template>
