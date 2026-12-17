<script setup>
import { computed, watch, onMounted } from 'vue';
import { polygon, featureCollection } from '@turf/helpers';

import CustomPaginationLabels from '@/components/pagination/CustomPaginationLabels.vue';
import PaginationWithSearch from '@/components/pagination/PaginationWithSearch.vue';
import useTables from '@/composables/useTables';
import useTableSearch from '@/composables/useTableSearch';
import useRemoteTableUi from '@/composables/useRemoteTableUi';
const { paginationOptions } = useTables();

import { useMainStore } from '@/stores/MainStore';
const MainStore = useMainStore();
import { useLiStore } from '@/stores/LiStore';
const LiStore = useLiStore();
import { useMapStore } from '@/stores/MapStore';
import useMapSource from '@/composables/useMapSource';
const MapStore = useMapStore();
const { setSourceData } = useMapSource();

import VerticalTable from '../VerticalTable.vue';

import useTransforms from '@/composables/useTransforms';
const { prettyNumber } = useTransforms();

onMounted(async () => {
  if (LiStore.liBuildingFootprints.features) {
    await setLiBuildingFootprints(LiStore.liBuildingFootprints);
  }
});

// BUILDING FOOTPRINTS
const liBuildingFootprints = computed(() => LiStore.liBuildingFootprints);
const liBuildingFootprintsLength = computed(() => {
  if (LiStore.liBuildingFootprints.features){
    return LiStore.liBuildingFootprints.features.length;
  } else {
    return 0;
  }
});

watch (liBuildingFootprints,
  async (newLiBuildingFootprints) => {
    if (import.meta.env.VITE_DEBUG == 'true') console.log('watch newLiBuildingFootprints.features:', newLiBuildingFootprints.features);
    setSourceData('liBuildingFootprints', featureCollection([]));
    if (newLiBuildingFootprints.features) {
      setLiBuildingFootprints(newLiBuildingFootprints);
    }
  }
)

const setLiBuildingFootprints = async(footprints) => {
  if (!footprints.features.length) return;
  LiStore.selectedLiBuildingNumber = footprints.features[0].attributes.bin;

  let features = [];
  for (let item of footprints.features) {
    features.push(polygon([item.geometry.rings[0]], { id: item.attributes.bin, type: 'liBuildingFootprints' }));
  }
  let geojson = featureCollection(features);
  setSourceData('liBuildingFootprints', geojson);
};

const selectedLiBuildingNumber = computed(() => LiStore.selectedLiBuildingNumber);
const selectedLiBuilding = computed(() => {
  if (!LiStore.liBuildingFootprints.features) return;
  return LiStore.liBuildingFootprints.features.filter(feature => feature.attributes.bin === selectedLiBuildingNumber.value)[0];
});

const handleBinClick = (bin) => {
  LiStore.selectedLiBuildingNumber = bin;
};

// BUILDING CERTIFICATIONS
const buildingCertsCompareFn = (a, b) => new Date(b.expirationdate) - new Date(a.expirationdate);
const selectedBuildingCerts = computed(() => {
  if (!LiStore.liBuildingCerts.rows || !selectedLiBuildingNumber.value) return [];
  return LiStore.liBuildingCerts.rows.filter(building => building.bin == selectedLiBuildingNumber.value).sort(buildingCertsCompareFn);
});

// PERMITS
const permitsCompareFn = (a, b) => new Date(b.permitissuedate) - new Date(a.permitissuedate);

// remote mode: parcels over the store's permit threshold page and search server-side
const permitsRemote = computed(() => LiStore.liPermitsRemote);
let permitsUi;
const { searchTerm: permitsSearchTerm, searchEnabled: permitsSearchThreshold, filterRows: filterPermitRows } = useTableSearch({
  fields: [ 'permitnumber', 'permitdescription', 'status' ],
  onSearch: async (term) => {
    if (!permitsRemote.value) return;
    await LiStore.setPermitsSearch(term);
    permitsUi.currentPage.value = 1;
    permitsUi.load();
  },
});
permitsUi = useRemoteTableUi({
  isRemote: () => LiStore.liPermitsRemote,
  resetKey: () => LiStore.liPermitsBaseSql,
  fetchUiPage: (page, perPage) => LiStore.permitsUiPage(page, perPage),
  setSort: (field, type) => LiStore.setPermitsSort(field, type),
  // a new address means a fresh table: clear any leftover search
  onReset: () => { if (permitsSearchTerm.value) permitsSearchTerm.value = ''; },
});

const permits = computed(() => {
  if (permitsRemote.value) {
    return permitsUi.rows.value;
  }
  const rows = LiStore.liPermits.rows ? [ ...LiStore.liPermits.rows ].sort(permitsCompareFn) : null;
  return filterPermitRows(rows);
});
const permitsLength = computed(() => {
  if (permitsRemote.value) {
    return LiStore.liPermitsTotal || 0;
  }
  return permits.value && permits.value.length ? permits.value.length : 0;
});
// the search bar and the pagination row both key off the unfiltered total: vue-good-table
// only renders the pagination-top slot (which holds the search input) while paging is
// enabled, so a search that narrows to a handful of rows must not switch it off
const permitsUnfilteredTotal = computed(() => permitsRemote.value
  ? (LiStore.liPermitsGrandTotal || 0)
  : (LiStore.liPermits.rows ? LiStore.liPermits.rows.length : 0));
const permitsSearchEnabled = computed(() => permitsSearchThreshold(permitsUnfilteredTotal.value));

// PERMIT DOCUMENTS - newest first; rows with no date sort last
const permitDocumentsCompareFn = (a, b) => new Date(b.sort_date || 0) - new Date(a.sort_date || 0);
const liEclipsePermitDocuments = computed(() => LiStore.liEclipsePermitDocuments.rows);
const liPermitDocs = computed(() => LiStore.liPermitDocs.rows);
const liAllPermitDocuments = computed(() => {
  if (!liEclipsePermitDocuments.value || !liPermitDocs.value) return [];
  return liEclipsePermitDocuments.value.concat(liPermitDocs.value).sort(permitDocumentsCompareFn);
});
const loadingPermitDocuments = computed(() => LiStore.loadingLiEclipsePermitDocuments || LiStore.loadingLiPermitDocs);

// INSPECTIONS
const inspectionsCompareFn = (a, b) => new Date(b.investigationcompleted) - new Date(a.investigationcompleted);
const inspections = computed(() => LiStore.liInspections.rows ? [ ...LiStore.liInspections.rows ].sort(inspectionsCompareFn) : null );
const inspectionsLength = computed(() => inspections.value && inspections.value.length ? inspections.value.length : 0);

// VIOLATIONS
const violationsCompareFn = (a, b) => new Date(b.casecreateddate) - new Date(a.casecreateddate);
const violations = computed(() => LiStore.liViolations.rows? [ ...LiStore.liViolations.rows ].sort(violationsCompareFn) : null );
const violationsLength = computed(() => violations.value && violations.value.length ? violations.value.length : 0);

// BUSINESS LICENSES
const businessLicensesCompareFn = (a, b) => new Date(b.initialissuedate) - new Date(a.initialissuedate);
const licensesRemote = computed(() => LiStore.liLicensesRemote);
let licensesUi;
const { searchTerm: licensesSearchTerm, searchEnabled: licensesSearchThreshold, filterRows: filterLicenseRows } = useTableSearch({
  fields: [ 'licensenum', 'business_name', 'licensetype', 'licensestatus' ],
  onSearch: async (term) => {
    if (!licensesRemote.value) return;
    await LiStore.setLicensesSearch(term);
    licensesUi.currentPage.value = 1;
    licensesUi.load();
  },
});
licensesUi = useRemoteTableUi({
  isRemote: () => LiStore.liLicensesRemote,
  resetKey: () => LiStore.liLicensesBaseSql,
  fetchUiPage: (page, perPage) => LiStore.licensesUiPage(page, perPage),
  setSort: (field, type) => LiStore.setLicensesSort(field, type),
  onReset: () => { if (licensesSearchTerm.value) licensesSearchTerm.value = ''; },
});
const businessLicenses = computed(() => {
  if (licensesRemote.value) {
    return licensesUi.rows.value;
  }
  const rows = LiStore.liBusinessLicenses.rows ? [ ...LiStore.liBusinessLicenses.rows ].sort(businessLicensesCompareFn) : null;
  return filterLicenseRows(rows);
});
const businessLicensesLength = computed(() => {
  if (licensesRemote.value) {
    return LiStore.liLicensesTotal || 0;
  }
  return businessLicenses.value && businessLicenses.value.length ? businessLicenses.value.length : 0;
});
const licensesUnfilteredTotal = computed(() => licensesRemote.value
  ? (LiStore.liLicensesGrandTotal || 0)
  : (LiStore.liBusinessLicenses.rows ? LiStore.liBusinessLicenses.rows.length : 0));
const licensesSearchEnabled = computed(() => licensesSearchThreshold(licensesUnfilteredTotal.value));

// L&I Appeals
const liAppealsCompareFn = (a, b) => new Date(b.createddate) - new Date(a.createddate);
const liAppeals = computed(() => LiStore.liAppeals.rows ? [ ...LiStore.liAppeals.rows ].sort(liAppealsCompareFn) : null );
const liAppealsLength = computed(() => liAppeals.value && liAppeals.value.length ? liAppeals.value.length : 0);

// TABLES

const buildingData = computed(() => {
  const selectedLiBuilding = LiStore.liBuildingFootprints.features.filter(feature => feature.attributes.bin === selectedLiBuildingNumber.value)[0];
  return [
    {
      label: 'Building ID',
      value: selectedLiBuilding.attributes.bin || 'N/A',
    },
    {
      label: 'Building Name',
      value: selectedLiBuilding.attributes.building_name || 'N/A',
    },
    {
      label: 'Parcel Address',
      value: selectedLiBuilding.attributes.address || 'N/A',
    },
    {
      label: 'Building Height (approx)',
      value: selectedLiBuilding.attributes.approx_hgt + ' ft' || 'N/A',
    },
    {
      label: 'Building Footprint (approx)',
      // databridge provides true square feet (square_ft); the ArcGIS layer only has
      // Shape__Area in web-mercator units, x 6.3225 approximates sq ft at Philly's latitude
      value: prettyNumber(Math.round(selectedLiBuilding.attributes.square_ft ?? selectedLiBuilding.attributes.Shape__Area * 6.3225)) + ' sq ft' || 'N/A',
    },
  ];
});

const buildingCertsTableData = computed(() => ({
  columns: [
    {
      label: 'Inspection Type',
      field: 'link',
      html: true,
    },
    {
      label: 'Date Inspected',
      field: 'inspectiondate',
      type: 'date',
      // 'T' (epoch millis) was the AGO-era format; carto and databridge serve ISO
      // strings, which parsed as invalid and left both date columns blank
      dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
      dateOutputFormat: 'MM/dd/yyyy',
    },
    {
      label: 'Inspection Result',
      field: 'inspectionresult',
    },
    {
      label: 'Expiration Date',
      field: 'expirationdate',
      type: 'date',
      dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
      dateOutputFormat: 'MM/dd/yyyy',
    }
  ],
  rows: selectedBuildingCerts.value || [],
}))

// Carto version with original date formats
// const buildingCertsTableDataCarto = computed({
//   columns: [
//     {
//       label: 'Inspection Type',
//       field: 'link',
//       html: true,
//     },
//     {
//       label: 'Date Inspected',
//       field: 'inspectiondate',
//       type: 'date',
//       dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
//       dateOutputFormat: 'MM/dd/yyyy',
//     },
//     {
//       label: 'Inspection Result',
//       field: 'inspectionresult',
//     },
//     {
//       label: 'Expiration Date',
//       field: 'expirationdate',
//       type: 'date',
//       dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
//       dateOutputFormat: 'MM/dd/yyyy',
//     }
//   ],
//   rows: selectedBuildingCerts.value || [],
// })

const permitsTableData = computed(() => {
  return {
    columns: [
      {
        label: 'Date',
        field: 'permitissuedate',
        type: 'date',
        dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
        dateOutputFormat: 'MM/dd/yyyy',
      },
      {
        label: 'ID',
        field: 'link',
        html: true,
      },
      {
        label: 'Description',
        field: 'permitdescription',
      },
      {
        label: 'Status',
        field: 'status',
      }
    ],
    rows: permits.value || [],
  }
});

const permitDocumentsTableData = computed(() => {
  return {
    columns: [
      {
        label: 'Date',
        field: 'doc_date',
        type: 'date',
        dateInputFormat: 'MM/dd/yyyy',
        dateOutputFormat: 'MM/dd/yyyy',
      },
      {
        label: 'Document Type',
        field: 'doc_type',
      },
      {
        label: 'Permit Number',
        field: 'permit_number',
        html: true,
      },
      {
        label: 'Permit Status',
        field: 'permit_status',
      },
      {
        label: '# Pages',
        field: 'pages',
        // pages are text ('124', 'N/A'); compare them as numbers, with N/A as 0
        sortFn: (x, y) => (Number(x) || 0) - (Number(y) || 0),
      },
      {
        label: 'View document',
        field: 'link',
        html: true,
      }
    ],
    rows: liAllPermitDocuments.value || [],
  }
});

const inspectionsTableData = computed(() => {
  return {
    columns: [
      {
        label: 'Date',
        field: 'investigationcompleted',
        type: 'date',
        dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
        dateOutputFormat: 'MM/dd/yyyy',
      },
      {
        label: 'ID',
        field: 'link',
        html: true,
      },
      {
        label: 'Description',
        field: 'description',
      },
      {
        label: 'Status',
        field: 'investigationstatus',
      }
    ],
    rows: inspections.value || [],
  }
});

const violationsTableData = computed(() => {
  return {
    columns: [
      {
        label: 'Date',
        field: 'casecreateddate',
        type: 'date',
        dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
        dateOutputFormat: 'MM/dd/yyyy',
      },
      {
        label: 'ID',
        field: 'link',
        html: true,
      },
      {
        label: 'Description',
        // field: 'violationcodetitle',
        field: 'novLink',
        html: true,
      },
      {
        label: 'Status',
        field: 'violationstatus',
      }
    ],
    rows: violations.value || [],
  }
});

const businessLicensesTableData = computed(() => {
  return {
    columns: [
      {
        label: 'Date',
        field: 'initialissuedate',
        type: 'date',
        dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
        dateOutputFormat: 'MM/dd/yyyy',
      },
      {
        label: 'License Number',
        field: 'link',
        html: true,
      },
      {
        label: 'Name',
        field: 'business_name',
      },
      {
        label: 'Type',
        field: 'licensetype',
      },
      {
        label: 'Status',
        field: 'licensestatus',
      }
    ],
    rows: businessLicenses.value || [],
  }
});

const liAppealsTableData = computed(() => {
  return {
    columns: [
      {
        label: 'Date',
        field: 'calendarlink',
        html: true,
        // type: 'date',
        // dateInputFormat: "yyyy-MM-dd'T'HH:mm:ssX",
        // dateOutputFormat: 'MM/dd/yyyy',
      },
      {
        label: 'Appeal Number',
        field: 'appeallink',
        html: true,
      },
      {
        label: 'Appeal Grounds',
        field: 'appealgrounds',
      },
      {
        label: 'Type',
        field: 'appealtype',
      },
      {
        label: 'Status',
        field: 'appealstatus',
      }
    ],
    rows: liAppeals.value || [],
  }
});

</script>

<template>
  <section>
    <div
      id="Licenses & Inspections-description"
      class="topic-info"
    >
      Licenses, inspections, permits, property maintenance violations, and zoning permit documents at your search address. Source: Department of Licenses & Inspections
    </div>

    <div class="summary mb-5">
      <span v-if="!LiStore.loadingLiBuildingFootprints">There {{ liBuildingFootprintsLength > 1 || liBuildingFootprintsLength == 0 ? 'are' : 'is' }} {{ liBuildingFootprintsLength }} {{ liBuildingFootprintsLength > 1 || liBuildingFootprintsLength == 0 ? 'buildings' : 'building' }} at this address</span>
      <span v-if="LiStore.loadingLiBuildingFootprints">Loading buildings </span>
      <font-awesome-icon
        v-if="LiStore.loadingLiBuildingFootprints"
        icon="fa-solid fa-spinner"
        spin
      />
    </div>
    <!-- Li Building Footprints Section -->
    <div
      v-if="selectedLiBuilding"
      id="li-building-div"
      class="columns add-borders p-2"
    >
      <div class="column is-12">
        <div v-if="selectedLiBuilding">
          <div class="columns is-multiline is-mobile">
            <button
              v-for="footprint in LiStore.liBuildingFootprints.features"
              :key="footprint.attributes.bin"
              class="li-building-select column is-2-desktop is-3-mobile has-text-centered add-borders pl-1 pr-1"
              :class="{ 'is-selected': footprint.attributes.bin === selectedLiBuildingNumber }"
              @click="handleBinClick(footprint.attributes.bin)"
            >
              {{ footprint.attributes.bin }}
            </button>
          </div>

          <!-- Li Building info-->
          <vertical-table
            table-id="buildingTable"
            :data="buildingData"
          />
          <br>

          <!-- Building Certs Table -->
          <h2 class="subtitle mb-3 is-5 table-title">
            Building Certifications
            <font-awesome-icon
              v-if="LiStore.loadingLiBuildingCerts"
              icon="fa-solid fa-spinner"
              spin
            />
            <span v-else>({{ buildingCertsTableData.rows.length }})</span>
          </h2>
          <p class="title-addition">
            Selected Building
          </p>
          <div
            v-if="selectedBuildingCerts"
            class="horizontal-table"
          >
            <vue-good-table
              id="building-certs"
              :columns="buildingCertsTableData.columns"
              :rows="buildingCertsTableData.rows"
              :pagination-options="paginationOptions(buildingCertsTableData.rows.length)"
              style-class="table"
            >
              <template #emptystate>
                <div v-if="LiStore.loadingLiBuildingCerts">
                  Loading building certifications... <font-awesome-icon
                    icon="fa-solid fa-spinner"
                    spin
                  />
                </div>
                <div v-else>
                  No building certifications found for the selected building
                </div>
              </template>
              <template #pagination-top="props">
                <custom-pagination-labels
                  :mode="'pages'"
                  :total="props.total"
                  :per-page="5"
                  @page-changed="props.pageChanged"
                  @per-page-changed="props.perPageChanged"
                />
              </template>
            </vue-good-table>
          </div>
          <div
            v-if="selectedBuildingCerts"
            class="table-link"
          >
            <a
              target="_blank"
              :href="`https://li.phila.gov/Property-History/search?address=${encodeURIComponent(MainStore.currentAddress)}`"
            >See all building certifications for this property at L&I Property History <font-awesome-icon icon="fa-solid fa-external-link" /></a>
          </div>
        </div>
      </div>
    </div>

    <!-- Li Permits Table -->
    <div class="data-section">
      <h2 class="subtitle mb-3 is-5 table-title">
        Permits
        <font-awesome-icon
          v-if="LiStore.loadingLiPermits"
          icon="fa-solid fa-spinner"
          spin
        />
        <span v-else>({{ permitsLength }})</span>
      </h2>
      <div
        v-if="permitsTableData.rows"
        class="horizontal-table"
      >
        <vue-good-table
          id="permits"
          :mode="permitsRemote ? 'remote' : ''"
          :columns="permitsTableData.columns"
          :rows="permitsTableData.rows"
          :total-rows="permitsRemote ? permitsLength : undefined"
          :pagination-options="paginationOptions(permitsUnfilteredTotal)"
          style-class="table"
          @page-change="permitsUi.onPageChange"
          @per-page-change="permitsUi.onPerPageChange"
          @sort-change="permitsUi.onSortChange"
>
          <template #emptystate>
            <div v-if="LiStore.loadingLiPermits">
              Loading permits... <font-awesome-icon
                icon="fa-solid fa-spinner"
                spin
              />
            </div>
            <div v-else>
              No permits found
            </div>
          </template>
          <template #pagination-top="props">
            <pagination-with-search
              v-model="permitsSearchTerm"
              :search-enabled="permitsSearchEnabled"
              placeholder="Search Permits"
              :total="props.total"
              @page-changed="props.pageChanged"
              @per-page-changed="props.perPageChanged"
            />
          </template>
        </vue-good-table>
      </div>
      <a
        class="table-link"
        target="_blank"
        :href="`https://li.phila.gov/Property-History/search?address=${encodeURIComponent(MainStore.currentAddress)}`"
      >See all permits at L&I Property History <font-awesome-icon icon="fa-solid fa-external-link" /></a>
    </div>

    <!-- liEclipsePermitDocuments and liPermitDocs Table-->
    <div class="data-section">
      <h2 class="subtitle mb-3 is-5 table-title">
        Permit Documents
        <font-awesome-icon
          v-if="loadingPermitDocuments"
          icon="fa-solid fa-spinner"
          spin
        />
        <span v-else>({{ permitDocumentsTableData.rows.length }})</span>
      </h2>
      <div
        v-if="permitDocumentsTableData.rows"
        class="horizontal-table"
      >
        <vue-good-table
          id="permit-documents"
          :columns="permitDocumentsTableData.columns"
          :rows="permitDocumentsTableData.rows"
          style-class="table"
          :pagination-options="paginationOptions(permitDocumentsTableData.rows.length)"
        >
          <template #emptystate>
            <div v-if="loadingPermitDocuments">
              Loading permit documents... <font-awesome-icon
                icon="fa-solid fa-spinner"
                spin
              />
            </div>
            <div v-else>
              No permit documents found
            </div>
          </template>
          <template #pagination-top="props">
            <custom-pagination-labels
              :mode="'pages'"
              :total="props.total"
              :per-page="5"
              @page-changed="props.pageChanged"
              @per-page-changed="props.perPageChanged"
            />
          </template>
        </vue-good-table>
      </div>
      <a
        class="table-link"
        target="_blank"
        href="https://www.phila.gov/documents/interpreting-historic-certificates-of-occupancy/"
      >Learn more about understanding and interpreting permit documents <font-awesome-icon icon="fa-solid fa-external-link" /></a>
    </div>

    <!-- Li Inspections Table -->
    <div class="data-section">
      <h2 class="subtitle mb-3 is-5 table-title">
        Inspections
        <font-awesome-icon
          v-if="LiStore.loadingLiInspections"
          icon="fa-solid fa-spinner"
          spin
        />
        <span v-else>({{ inspectionsLength }})</span>
      </h2>
      <div
        v-if="inspectionsTableData.rows"
        class="horizontal-table"
      >
        <vue-good-table
          id="inspections"
          :columns="inspectionsTableData.columns"
          :rows="inspectionsTableData.rows"
          :pagination-options="paginationOptions(inspectionsTableData.rows.length)"
          style-class="table"
        >
          <template #emptystate>
            <div v-if="LiStore.loadingLiInspections">
              Loading inspections... <font-awesome-icon
                icon="fa-solid fa-spinner"
                spin
              />
            </div>
            <div v-else>
              No inspections found
            </div>
          </template>
          <template #pagination-top="props">
            <custom-pagination-labels
              :mode="'pages'"
              :total="props.total"
              :per-page="5"
              @page-changed="props.pageChanged"
              @per-page-changed="props.perPageChanged"
            />
          </template>
        </vue-good-table>
      </div>
      <a
        class="table-link"
        target="_blank"
        :href="`https://li.phila.gov/Property-History/search?address=${encodeURIComponent(MainStore.currentAddress)}`"
      >See all inspections at L&I Property History <font-awesome-icon icon="fa-solid fa-external-link" /></a>
    </div>

    <!-- Li Violations Table -->
    <div class="data-section">
      <h2 class="subtitle mb-3 is-5 table-title">
        Violations
        <font-awesome-icon
          v-if="LiStore.loadingLiViolations"
          icon="fa-solid fa-spinner"
          spin
        />
        <span v-else>({{ violationsLength }})</span>
      </h2>
      <div
        v-if="violationsTableData.rows"
        class="horizontal-table"
      >
        <vue-good-table
          id="violations"
          :columns="violationsTableData.columns"
          :rows="violationsTableData.rows"
          :pagination-options="paginationOptions(violationsTableData.rows.length)"
          style-class="table"
        >
          <template #emptystate>
            <div v-if="LiStore.loadingLiViolations">
              Loading violations... <font-awesome-icon
                icon="fa-solid fa-spinner"
                spin
              />
            </div>
            <div v-else>
              No violations found
            </div>
          </template>
          <template #pagination-top="props">
            <custom-pagination-labels
              :mode="'pages'"
              :total="props.total"
              :per-page="5"
              @page-changed="props.pageChanged"
              @per-page-changed="props.perPageChanged"
            />
          </template>
        </vue-good-table>
      </div>
      <a
        class="table-link"
        target="_blank"
        :href="`https://li.phila.gov/Property-History/search?address=${encodeURIComponent(MainStore.currentAddress)}`"
      >See all violations at L&I Property History <font-awesome-icon icon="fa-solid fa-external-link" /></a>
    </div>

    <!-- L&I Appeals Table -->
    <div class="data-section">
      <h2 class="subtitle mb-3 is-5 table-title">
        L&I Appeals
        <font-awesome-icon
          v-if="LiStore.loadingLiAppeals"
          icon="fa-solid fa-spinner"
          spin
        />
        <span v-else>({{ liAppealsLength }})</span>
      </h2>
      <div
        v-if="liAppealsTableData"
        class="horizontal-table"
      >
        <vue-good-table
          id="li-appeals"
          :columns="liAppealsTableData.columns"
          :rows="liAppealsTableData.rows"
          :pagination-options="paginationOptions(liAppealsTableData.rows.length)"
          style-class="table"
        >
          <template #emptystate>
            <div v-if="LiStore.loadingLiAppeals">
              Loading L&I appeals... <font-awesome-icon
                icon="fa-solid fa-spinner"
                spin
              />
            </div>
            <div v-else>
              No L&I appeals found
            </div>
          </template>
          <template #pagination-top="props">
            <custom-pagination-labels
              :mode="'pages'"
              :total="props.total"
              :per-page="5"
              @page-changed="props.pageChanged"
              @per-page-changed="props.perPageChanged"
            />
          </template>
        </vue-good-table>
      </div>
      <a
        class="table-link"
        target="_blank"
        :href="`https://li.phila.gov/Property-History/search?address=${encodeURIComponent(MainStore.currentAddress)}`"
      >See all appeals at L&I Property History <font-awesome-icon icon="fa-solid fa-external-link" /></a>
    </div>

    <!-- Li Business Licenses Table -->
    <div class="data-section">
      <h2 class="subtitle mb-3 is-5 table-title">
        Business Licenses
        <font-awesome-icon
          v-if="LiStore.loadingLiBusinessLicenses"
          icon="fa-solid fa-spinner"
          spin
        />
        <span v-else>({{ businessLicensesLength }})</span>
      </h2>
      <div
        v-if="businessLicensesTableData"
        class="horizontal-table"
      >
        <vue-good-table
          id="business-licenses"
          :mode="licensesRemote ? 'remote' : ''"
          :columns="businessLicensesTableData.columns"
          :rows="businessLicensesTableData.rows"
          :total-rows="licensesRemote ? businessLicensesLength : undefined"
          :pagination-options="paginationOptions(licensesUnfilteredTotal)"
          style-class="table"
          @page-change="licensesUi.onPageChange"
          @per-page-change="licensesUi.onPerPageChange"
          @sort-change="licensesUi.onSortChange"
>
          <template #emptystate>
            <div v-if="LiStore.loadingLiBusinessLicenses">
              Loading business licenses... <font-awesome-icon
                icon="fa-solid fa-spinner"
                spin
              />
            </div>
            <div v-else>
              No business licenses found
            </div>
          </template>
          <template #pagination-top="props">
            <pagination-with-search
              v-model="licensesSearchTerm"
              :search-enabled="licensesSearchEnabled"
              placeholder="Search Business Licenses"
              :total="props.total"
              @page-changed="props.pageChanged"
              @per-page-changed="props.perPageChanged"
            />
          </template>
        </vue-good-table>
      </div>
      <a
        class="table-link"
        target="_blank"
        :href="`https://li.phila.gov/Property-History/search?address=${encodeURIComponent(MainStore.currentAddress)}`"
      >See all business licenses at L&I Property History <font-awesome-icon icon="fa-solid fa-external-link" /></a>
    </div>
  </section>
</template>

<style>

.summary {
  font-weight: bold;
}

.li-building-select {
  color: #444444;
  font-size: 1rem;
  background-color: white;
  cursor: pointer;
}

.li-building-select:hover {
  background-color: #f0f0f0;
}

#li-building-div {
  padding: 0px !important;
  margin-bottom: 1.5rem;
}

.title-addition {
  font-family: 'Montserrat';
  font-size: .95rem
}

@media
only screen and (max-width: 768px),
(min-device-width: 768px) and (max-device-width: 1024px)  {

  td[colspan="4"] {
    padding-left: 0px !important;
  }

	/* Label the data */

	#building-certs {

    td {
      min-height: 60px;
    }

    td:nth-of-type(1):before { content: "Inspection Type"; }
    td:nth-of-type(2):before { content: "Date Inspected"; }
    td:nth-of-type(3):before { content: "Inspection Result"; }
    td:nth-of-type(4):before { content: "Expiration Date"; }
  }

  #permits, #inspections, #violations {

    /* td:nth-of-type(1):before { content: "Date"; }} */
    td:nth-of-type(1):before { content: "Date"; }
    td:nth-of-type(2):before { content: "ID"; }
    td:nth-of-type(3):before { content: "Description"; }
    td:nth-of-type(4):before { content: "Status"; }
  }

  #permit-documents {
    /* margin-bottom: 2rem; */

    td {
      min-height: 60px;
    }

    td:nth-of-type(1):before { content: "Date"; }
    td:nth-of-type(2):before { content: "Document Type"; }
    td:nth-of-type(3):before { content: "Permit Number"; }
    td:nth-of-type(4):before { content: "Permit Status"; }
    td:nth-of-type(5):before { content: "# Pages"; }
    td:nth-of-type(6):before { content: "View document"; }
  }

  #business-licenses {
    td:nth-of-type(2) {
      min-height: 60px;
    }

    td:nth-of-type(1):before { content: "Date"; }
    td:nth-of-type(2):before { content: "License Number"; }
    td:nth-of-type(3):before { content: "Name"; }
    td:nth-of-type(4):before { content: "Type"; }
    td:nth-of-type(5):before { content: "Status"; }
  }

  #li-appeals {
    td:nth-of-type(2) {
      min-height: 60px;
    }

    td:nth-of-type(1):before { content: "Date"; }
    td:nth-of-type(2):before { content: "Appeal Number"; }
    td:nth-of-type(3):before { content: "Appeal Grounds"; }
    td:nth-of-type(4):before { content: "Type"; }
    td:nth-of-type(5):before { content: "Status"; }
  }

}



</style>
