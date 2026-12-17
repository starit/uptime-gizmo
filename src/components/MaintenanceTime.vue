<template>
    <div class="maintenance-time">
        <div v-if="maintenance.strategy === 'manual'">
            {{ $t("Manual") }}
        </div>
        <template v-else-if="slot">
            <div class="timeslot" dir="ltr">
                <time>{{ start.format(format) }}</time>
                <span>–</span>
                <time>{{ end.format(format) }}</time>
            </div>
            <div class="timezone">
                UTC{{ start.format("Z") }}
                <span v-if="maintenance.timezone !== 'UTC'">{{ maintenance.timezone }}</span>
            </div>
        </template>
        <span v-else>—</span>
    </div>
</template>

<script>
import dayjs from "dayjs";
import { SQL_DATETIME_FORMAT_WITHOUT_SECOND } from "../util.ts";

export default {
    props: {
        maintenance: {
            type: Object,
            required: true,
        },
    },
    data() {
        return { format: SQL_DATETIME_FORMAT_WITHOUT_SECOND };
    },
    computed: {
        slot() {
            return this.maintenance.timeslotList?.[0];
        },
        start() {
            return this.inTimezone(this.slot.startDate);
        },
        end() {
            return this.inTimezone(this.slot.endDate);
        },
    },
    methods: {
        inTimezone(value) {
            // Single windows use local wall time. Recurring slots are UTC instants.
            return this.maintenance.strategy === "single"
                ? dayjs.tz(value, this.maintenance.timezone)
                : dayjs(value).tz(this.maintenance.timezone);
        },
    },
};
</script>

<style lang="scss" scoped>
.maintenance-time {
    display: grid;
    gap: 0.1875rem;
    color: inherit;
    font-size: var(--text-meta);
    line-height: var(--line-meta);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
}

.timeslot {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.375rem;
}

.window-time .timezone {
    color: var(--color-text-muted);
}

.status-notice .maintenance-time {
    margin-top: 0.375rem;
}
</style>
