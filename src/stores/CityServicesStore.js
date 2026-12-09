import { defineStore } from 'pinia';
import { useGeocodeStore } from '@/stores/GeocodeStore.js'
import { useMapStore } from '@/stores/MapStore.js'

import axios from 'axios';
import { point, polygon, lineString } from '@turf/helpers';
import distance from '@turf/distance';
import explode from '@turf/explode';
import nearest from '@turf/nearest-point';

import slugify from 'slugify';

import useTransforms from '@/composables/useTransforms';
import { API_SOURCES } from '@/config/apiSources.js';
import { fetchRowsWithFallback, fetchTableWithFallback, fetchTableGeoJSON } from '@/util/databridge.js';
const { phoneNumber } = useTransforms();

// databridge has no select *: shape must be transformed to 4326 explicitly, so columns are listed
const SCHOOLS_DATABRIDGE_COLS = 'aun, school_num, enrollment, type, type_specific, location_id, school_name, school_name_label, street_address, zip_code, phone_number, grade_level, grade_org, objectid';
const POLICE_DATABRIDGE_COLS = 'dist_num, location, phone__, objectid';
const FIRE_DATABRIDGE_COLS = 'firesta_, eng, lad, med, bc, location, active, objectid';
const CATCHMENT_DATABRIDGE_COLS = {
  es: 'objectid, ms_id, ms_name, hs_id, hs_name, gr_id_k, gr_id_01, gr_id_02, gr_id_03, gr_id_04, gr_id_05, gr_id_06, gr_id_07, gr_id_08, gr_id_09, gr_id_10, gr_id_11, gr_id_12, es_grade, ms_grade, hs_grade, es_id, es_name',
  ms: 'objectid, ms_id, ms_name, ms_grade',
  hs: 'objectid, hs_id, hs_name, hs_grade',
};

export const useCityServicesStore = defineStore('CityServicesStore', {
  state: () => {
    return {
      dataError: false,
      loadingData: true,
      esCatchments: null,
      msCatchments: null,
      hsCatchments: null,
      allSchools: null,
      allPoliceStations: null,
      allLibraries: null,
      policeStation: null,
      nearbySchools: null,
      nearbyFireStations: null,
      nearbyRecreationFacilities: null,
      nearbyLibraries: null,
      elementarySchool: null,
      middleSchool: null,
      highSchool: null,
      dataFields: {
        nearbySchools: {
          title: 'Nearby Schools',
          id_field: 'id',
          info_field: 'school_name_label',
        },
        nearbyFireStations: {
          title: 'Nearby Fire Stations',
          id_field: 'id',
          info_field: 'stationInfo',
        },
        nearbyRecreationFacilities: {
          title: 'Nearby Recreation Facilities',
          id_field: 'id',
          info_field: 'public_name',
        },
        nearbyLibraries: {
          title: 'Nearby Free Library Locations',
          id_field: 'id',
          info_field: 'building',
        },
      },
      allParksRecLocationTypes: null,
    }
  },
  actions: {
    setDataError(error) {
      this.dataError = error;
    },
    setLoadingData(loading) {
      this.loadingData = loading;
    },
    async clearAllCityServicesData() {
      this.dataError = false;
      this.loadingData = true;
    },
    async fetchData(dataType) {
      if (import.meta.env.VITE_DEBUG) console.log('fetchData is running, dataType:', dataType);
      this.setLoadingData(false);
      const GeocodeStore = useGeocodeStore();
      const coordinates = GeocodeStore.aisData.features[0].geometry.coordinates;
      const MapStore = useMapStore();
      await MapStore.fillBufferForAddress(coordinates[0], coordinates[1], 5820);
      if (dataType === 'public-schools') {
        await this.fillNearbySchools();
      } else if (dataType === 'public-safety') {
        await this.fillNearbyFireStations();
      } else if (dataType === 'recreation-facilities') {
        await this.fillNearbyRecreationFacilities();
      } else if (dataType === 'free-library') {
        await this.fillNearbyLibraries();
      }
    },
    async fillAllCatchments() {
      try {
        if (API_SOURCES.schoolCatchments === 'databridge') {
          let allLevels = true;
          for (const level of ['es', 'ms', 'hs']) {
            const data = await fetchTableGeoJSON({ table: `schooldist_catchments_${level}`, fields: CATCHMENT_DATABRIDGE_COLS[level] });
            if (data) {
              this[`${level}Catchments`] = data;
            } else {
              allLevels = false;
              break;
            }
          }
          if (allLevels) {
            this.setLoadingData(false);
            return;
          }
          console.warn('nearbyCatchments - databridge request failed, falling back to direct arcgis');
        }
        const params = {
          where: '1=1',
          outFields: '*',
          f: 'geojson',
        }
        const esResponse = await axios.get('https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/SchoolDist_Catchments_ES/FeatureServer/0/query?', { params });
        if (esResponse.status === 200) {
          const data = esResponse.data;
          this.esCatchments = data;
          this.setLoadingData(false);
        } else {
          if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearbyCatchments - await resolved but HTTP status was not successful');
          this.setLoadingData(false);
          this.setDataError(true);
        }


        const msResponse = await axios.get('https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/SchoolDist_Catchments_MS/FeatureServer/0/query?', { params });
        if (msResponse.status === 200) {
          const data = msResponse.data;
          this.msCatchments = data;
          this.setLoadingData(false);
        } else {
          if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearbyCatchments - await resolved but HTTP status was not successful');
          this.setLoadingData(false);
          this.setDataError(true);
        }

        const hsResponse = await axios.get('https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/SchoolDist_Catchments_HS/FeatureServer/0/query?', { params });
        if (hsResponse.status === 200) {
          const data = hsResponse.data;
          this.hsCatchments = data;
          this.setLoadingData(false);
        } else {
          if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearbyCatchments - await resolved but HTTP status was not successful');
          this.setLoadingData(false);
          this.setDataError(true);
        }

      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('nearbyCatchments - await never resolved, failed to fetch address data');
        this.setLoadingData(false);
        this.setDataError(true);
      }
    },
    async fillAllPoliceStations() {
      const params = {
        where: '1=1',
        outFields: '*',
        f: 'geojson',
      }
      try {
        if (API_SOURCES.policeStations === 'databridge') {
          const data = await fetchTableGeoJSON({ table: 'police_stations', fields: POLICE_DATABRIDGE_COLS });
          if (data) {
            this.allPoliceStations = data;
            this.setLoadingData(false);
            return;
          }
          console.warn('allPoliceStations - databridge request failed, falling back to direct arcgis');
        }
        const response = await axios.get('https://services.arcgis.com/fLeGjb7u4uXqeF9q/arcgis/rest/services/Police_Stations/FeatureServer/0/query?', { params });
        if (response.status === 200) {
          const data = response.data;
          this.allPoliceStations = data;
          this.setLoadingData(false);
        } else {
          if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearby311 - await resolved but HTTP status was not successful');
          this.setLoadingData(false);
          this.setDataError(true);
        }
      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('allPoliceStations - await never resolved, failed to fetch address data');
        this.setLoadingData(false);
        this.setDataError(true);
      }
    },
    async fillAllSchools() {
      try {
        if (API_SOURCES.schools === 'databridge') {
          const data = await fetchTableGeoJSON({ table: 'schools', fields: SCHOOLS_DATABRIDGE_COLS });
          if (data) {
            this.allSchools = data;
            this.setLoadingData(false);
            return;
          }
          console.warn('allSchools - databridge request failed, falling back to direct arcgis');
        }
        const params = {
          where: '1=1',
          outFields: '*',
          f: 'geojson',
        }
        const response = await axios.get('https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/Schools/FeatureServer/0/query?', { params });
        if (response.status === 200) {
          const data = response.data;
          this.allSchools = data;
          this.setLoadingData(false);
        } else {
          if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearby311 - await resolved but HTTP status was not successful');
          this.setLoadingData(false);
          this.setDataError(true);
        }
      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('nearby311 - await never resolved, failed to fetch address data');
        this.setLoadingData(false);
        this.setDataError(true);
      }
    },
    async fillNearbySchools() {

      //let response;
      try {
        this.setLoadingData(true);
        const GeocodeStore = useGeocodeStore();
        const MapStore = useMapStore();
        const buffer = MapStore.bufferForAddress;
        let data;
        if (API_SOURCES.schools === 'databridge') {
          // same semantics as the buffer-contains query below: the city-services buffer is
          // 5820ft (see the fillBufferForAddress call in fetchData). shape is native
          // EPSG:2272 whose units are feet, so ST_DWithin takes the distance directly
          const coords = GeocodeStore.aisData.features[0].geometry.coordinates;
          data = await fetchTableGeoJSON({ table: 'schools', fields: SCHOOLS_DATABRIDGE_COLS, where: `upper(type_specific) IN ('DISTRICT', 'CHARTER') and ST_DWithin(shape, ST_Transform(ST_SetSRID(ST_MakePoint(${coords[0]}, ${coords[1]}), 4326), 2272), 5820)` });
          if (!data) console.warn('nearbySchools - databridge request failed, falling back to direct arcgis');
        }
        if (!data) {
          const url = 'https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/Schools/FeatureServer/0/query?';
          const params = {
            'returnGeometry': true,
            'where': "type_specific IN ('district', 'charter')",
            'outSR': 4326,
            'outFields': '*',
            'inSr': 4326,
            'geometryType': 'esriGeometryPolygon',
            'spatialRel': 'esriSpatialRelContains',
            'f': 'geojson',
            'geometry': JSON.stringify({ "rings": buffer, "spatialReference": { "wkid": 4326 } }),
          };
          const response = await axios.get(url, { params });
          if (response.status !== 200) {
            if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearbySchools - await resolved but HTTP status was not successful');
            return;
          }
          data = response.data;
        }
        // the designated schools are filtered out reactively in NearbySchools.vue's
        // computed - they resolve there from allSchools + catchments, possibly after
        // this fetch runs, so filtering here raced and missed them
        let features = (data || {}).features;
        const feature = GeocodeStore.aisData.features[0];
        const from = point(feature.geometry.coordinates);

        features = features.map(feature => {
          const featureCoords = feature.geometry.coordinates;
          let dist;
          if (Array.isArray(featureCoords[0])) {
            let instance;
            if (feature.geometry.type === 'LineString') {
              instance = lineString([featureCoords[0], featureCoords[1]], { name: 'line 1' });
            } else {
              instance = polygon([featureCoords[0]]);
            }
            const vertices = explode(instance);
            const closestVertex = nearest(from, vertices);
            dist = distance(from, closestVertex, { units: 'miles' });
          } else {
            const to = point(featureCoords);
            dist = distance(from, to, { units: 'miles' });
          }
          // const distFeet = parseInt(dist * 5280);
          feature.properties.distance_mi = dist.toFixed(2) + ' mi';
          feature.properties.schoolInfo = '<b>' + feature.properties.school_name_label + '</b><br>' + feature.properties.street_address + '<br>Philadelphia, PA ' + feature.properties.zip_code + '<br>' + feature.properties.phone_number;
          return feature;
        });

        this.nearbySchools = features;
        this.setLoadingData(false);
      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('nearbySchools - await never resolved, failed to fetch address data');
      }

    },
    async fillNearbyFireStations() {
      try {
        this.setLoadingData(true);
        const GeocodeStore = useGeocodeStore();
        const MapStore = useMapStore();
        const buffer = MapStore.bufferForAddress;
        let data;
        if (API_SOURCES.fireStations === 'databridge') {
          // same 5820ft city-services buffer semantics as the buffer-contains query below;
          // shape is native EPSG:2272 whose units are feet
          const coords = GeocodeStore.aisData.features[0].geometry.coordinates;
          data = await fetchTableGeoJSON({ table: 'fire_dept_facilities', fields: FIRE_DATABRIDGE_COLS, where: `firesta_ is not null and ST_DWithin(shape, ST_Transform(ST_SetSRID(ST_MakePoint(${coords[0]}, ${coords[1]}), 4326), 2272), 5820)` });
          if (!data) console.warn('nearbyFireStations - databridge request failed, falling back to direct arcgis');
        }
        if (!data) {
          const url = 'https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/Fire_Dept_Facilities/FeatureServer/0/query?';
          const params = {
            'returnGeometry': true,
            'where': 'FIRESTA_ IS NOT NULL',
            'outSR': 4326,
            'outFields': '*',
            'inSr': 4326,
            'geometryType': 'esriGeometryPolygon',
            'spatialRel': 'esriSpatialRelContains',
            'f': 'geojson',
            'geometry': JSON.stringify({ "rings": buffer, "spatialReference": { "wkid": 4326 } }),
          };

          const response = await axios.get(url, { params });
          if (response.status !== 200) {
            if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearbyFireStations - await resolved but HTTP status was not successful');
            return;
          }
          data = response.data;
        }
        {
          let features = (data || {}).features;
          const feature = GeocodeStore.aisData.features[0];
          const from = point(feature.geometry.coordinates);

          features = features.map(feature => {
            const featureCoords = feature.geometry.coordinates;
            let dist;
            if (Array.isArray(featureCoords[0])) {
              let instance;
              if (feature.geometry.type === 'LineString') {
                instance = lineString([featureCoords[0], featureCoords[1]], { name: 'line 1' });
              } else {
                instance = polygon([featureCoords[0]]);
              }
              const vertices = explode(instance);
              const closestVertex = nearest(from, vertices);
              dist = distance(from, closestVertex, { units: 'miles' });
            } else {
              const to = point(featureCoords);
              dist = distance(from, to, { units: 'miles' });
            }
            // const distFeet = parseInt(dist * 5280);
            feature.properties.distance_mi = dist.toFixed(2) + ' mi';
            feature.properties.stationInfo = '<b>';
            feature.properties.eng && feature.properties.eng != 0 ? feature.properties.stationInfo += 'Engine ' + feature.properties.eng : '';
            feature.properties.eng && feature.properties.eng != 0 && feature.properties.lad && feature.properties.lad != 0 ? feature.properties.stationInfo += ' / ' : '';
            feature.properties.lad && feature.properties.lad != 0 ? feature.properties.stationInfo += 'Ladder ' + feature.properties.lad : '';
            feature.properties.lad && feature.properties.lad != 0 && feature.properties.med && feature.properties.med != 0 || feature.properties.eng && feature.properties.eng != 0 && feature.properties.med && feature.properties.med != 0 ? feature.properties.stationInfo += ' / ' : '';
            feature.properties.med && feature.properties.med != 0 ? feature.properties.stationInfo += 'Medic ' + feature.properties.med : '';
            feature.properties.stationInfo += '</b>';

            feature.properties.stationInfoAddress = feature.properties.stationInfo + '<br>' + feature.properties.location;
            return feature;
          });

          this.nearbyFireStations = features;
          this.setLoadingData(false);
        }
      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('nearbyFireStations - await never resolved, failed to fetch address data');
      }
    },
    async fillAllParksRecLocationTypes() {
      try {
        // the AGO layer this used to fetch was retired when the table was published
        // to carto/databridge (2026-09-10), so the fallback here is direct carto
        const data = await fetchTableWithFallback('parksRecLocationTypes', { table: 'ppr_location_types_atlas' });
        if (data) {
          this.allParksRecLocationTypes = data.rows;
        } else {
          if (import.meta.env.VITE_DEBUG == 'true') console.warn('parksRecLocationTypes - await resolved but HTTP status was not successful');
        }
      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('parksRecLocationTypes - await never resolved, failed to fetch data');
      }
    },
    async fillNearbyRecreationFacilities() {
      try {
        const GeocodeStore = useGeocodeStore();
        this.setLoadingData(true);
        const feature = GeocodeStore.aisData.features[0];

        // carto's geometry column is the_geom (4326); databridge's is shape (2272)
        const buildQuery = (geomExpr, geomCol) => {
          const distQuery = "(ST_Distance(" + geomExpr + "::geography, ST_SetSRID(ST_Point("
            + feature.geometry.coordinates[0]
            + "," + feature.geometry.coordinates[1]
            + "),4326)::geography))";

          const latQuery = `ST_Y(${geomExpr})`;
          const lngQuery = `ST_X(${geomExpr})`;

          let query = `WITH pprf AS (SELECT * FROM ppr_facilities) `
          query += `SELECT pprf.location_type, pprf.public_name, pprf.address, pprf.contact_phone, pprf.location_contact_name, pprf.id, pprf.facility_type, pprf.facility_description, ${distQuery} as distance, ${latQuery} as lat, ${lngQuery} as lng FROM ppr_website_locatorpoints pprlp`
          query += ` LEFT JOIN pprf ON pprf.website_locator_points_link_id = pprlp.linkid`
          query += ` WHERE pprf.facility_is_published='true' and ${distQuery} < 1609.34`;
          query += ` GROUP BY pprf.location_type, pprf.public_name, pprf.address, pprf.contact_phone, pprf.location_contact_name, ${geomCol}, pprf.facility_type, pprf.facility_description, pprf.id`;
          query += ` ORDER BY distance`;
          return query;
        };

        const data = await fetchRowsWithFallback('nearbyRecreationFacilities', {
          databridge: buildQuery('ST_Transform(pprlp.shape, 4326)', 'pprlp.shape'),
          carto: buildQuery('pprlp.the_geom', 'pprlp.the_geom'),
        });
        if (data) {
          if (import.meta.env.VITE_DEBUG) console.log('nearbyRecreationFacilities, data:', data);
          data.rows.forEach(row => {
            // the ppr json columns (address, location_type) are typed text, so both
            // carto and databridge serialize them as strings
            if (typeof row.address === 'string' && row.address) {
              row.address = JSON.parse(row.address);
            }
            if (typeof row.location_type === 'string' && row.location_type) {
              row.location_type = JSON.parse(row.location_type);
            }
            row.distance_mi = (row.distance / 1609.34).toFixed(2) + ' mi';
            if (row.public_name) {
              row.location = `<a target="_blank" href="https://www.phila.gov/parks-rec-finder/#/location/${slugify(row.public_name.toLowerCase())}/${row.id}">${row.public_name}</a><br>${row.address.full}`;
            } else {
              row.location = `<a target="_blank" href="https://www.phila.gov/parks-rec-finder/#/location/${row.public_name}/${row.id}">${row.public_name}</a><br>${row.address}`;
            }

            if (row.contact_phone) {
              row.location += `<br>${phoneNumber(row.contact_phone)}`;
            }

            if (row.location_contact_name && row.location_contact_name.includes('@')) {
              row.location += `<br><a href="mailto:${row.location_contact_name}">${row.location_contact_name}</a>`;
            } else if (row.location_contact_name) {
              row.location += `<br>${row.location_contact_name}`;
            }

            row.features = `Facilities: `;
            if (row.location_type) {
              for (const [i, locType] of row.location_type.entries()) {
                if (this.allParksRecLocationTypes) {
                  const locTypeObj = this.allParksRecLocationTypes.find(type => type.id == locType);
                  if (import.meta.env.VITE_DEBUG) console.log('i:', i, 'locType:', locType, 'locTypeObj:', locTypeObj);
                  if (locTypeObj && i === row.location_type.length - 1) {
                    row.features += `${locTypeObj.display_location_type}`;
                  } else if (locTypeObj) {
                    row.features += `${locTypeObj.display_location_type}, `;
                  } else {
                    row.features += 'Swimming Pool';
                  }
                }
              }
            }
            if (import.meta.env.VITE_DEBUG) console.log('after loop row.features:', row.features);
            if (row.facility_description) {
              row.features += `<br><div class="description">${row.facility_description.split('---')[0]}</div>`;
            }

          });
          this.nearbyRecreationFacilities = data.rows;
          this.setLoadingData(false);
        } else {
          if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearbyRecreationFacilities - await resolved but HTTP status was not successful');
        }
      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('nearbyRecreationFacilities - await never resolved, failed to fetch address data');
      }
    },
    async fillNearbyLibraries() {
      try {
        this.setLoadingData(true);
        const GeocodeStore = useGeocodeStore();
        if (!this.allLibraries) {
          const data = await fetchTableGeoJSON({ table: 'library_locations' });
          if (!data) {
            if (import.meta.env.VITE_DEBUG == 'true') console.warn('nearbyLibraries - failed to fetch library_locations');
            this.setLoadingData(false);
            this.setDataError(true);
            return;
          }
          this.allLibraries = data;
        }
        const addressFeature = GeocodeStore.aisData.features[0];
        const from = point(addressFeature.geometry.coordinates);
        const maxDistanceMiles = 5820 / 5280;

        const features = (this.allLibraries.features || [])
          .map(feature => {
            const to = point(feature.geometry.coordinates);
            const dist = distance(from, to, { units: 'miles' });
            return { feature, dist };
          })
          .filter(({ dist }) => dist <= maxDistanceMiles)
          .sort((a, b) => a.dist - b.dist || (a.feature.properties.building || '').localeCompare(b.feature.properties.building || ''))
          .map(({ feature, dist }) => {
            const props = { ...feature.properties };
            props.distance_mi = dist.toFixed(2) + ' mi';
            const nameHtml = props.library_url
              ? `<a target="_blank" href="${props.library_url}">${props.building}</a>`
              : `<b>${props.building}</b>`;
            let info = nameHtml;
            if (props.address) {
              info += `<br>${props.address}`;
            }
            if (props.zip_code) {
              info += `<br>Philadelphia, PA ${props.zip_code}`;
            }
            if (props.phone_number && props.phone_number.trim()) {
              info += `<br>${props.phone_number.trim()}`;
            }
            props.libraryInfo = info;
            return { ...feature, properties: props };
          });

        this.nearbyLibraries = features;
        this.setLoadingData(false);
      } catch {
        if (import.meta.env.VITE_DEBUG == 'true') console.error('nearbyLibraries - await never resolved, failed to fetch address data');
        this.setLoadingData(false);
        this.setDataError(true);
      }
    },
  },
});
