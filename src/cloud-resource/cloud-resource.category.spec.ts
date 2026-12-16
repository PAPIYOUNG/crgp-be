import { CloudResourceService } from '@/cloud-resource/cloud-resource.service';
import {
  MANUAL_RESOURCE_TYPE_MAP,
  RESOURCE_SERVICE_MAP
} from '@/common/constant/cloud-resource.constants';
import { PrismaService } from '@/database/prisma.service';
import { demoResources } from '../../prisma/demo/data/resources';

/*
 * Regression for F-2: the `service` filter (RESOURCE_SERVICE_MAP) and the
 * list summary (getResourceServiceCategory) must classify every resource
 * type the same way, otherwise e.g. ?service=EC2 returns more rows than the
 * EC2 summary card shows.
 */
const service = new CloudResourceService({} as PrismaService);
const categoryOf = (resourceType: string) =>
  service['getResourceServiceCategory'](resourceType);

type ServiceKey = keyof typeof RESOURCE_SERVICE_MAP;
const serviceKeys = Object.keys(RESOURCE_SERVICE_MAP) as ServiceKey[];

/* mirrors the `service` filter: resourceType IN RESOURCE_SERVICE_MAP[key] */
const filterMatches = (key: ServiceKey, resourceType: string) =>
  (RESOURCE_SERVICE_MAP[key] as readonly string[]).includes(resourceType);

describe('cloud resource category consistency', () => {
  it.each(serviceKeys)(
    'every %s filter type is summarised under the same category',
    (key) => {
      for (const resourceType of RESOURCE_SERVICE_MAP[key]) {
        expect([resourceType, categoryOf(resourceType)]).toEqual([
          resourceType,
          key
        ]);
      }
    }
  );

  it('assigns each resource type to exactly one filter category', () => {
    const seen = new Map<string, ServiceKey>();
    for (const key of serviceKeys) {
      for (const resourceType of RESOURCE_SERVICE_MAP[key]) {
        expect(seen.get(resourceType)).toBeUndefined();
        seen.set(resourceType, key);
      }
    }
  });

  it('classifies manual resource types consistently', () => {
    const expected: Record<keyof typeof MANUAL_RESOURCE_TYPE_MAP, string> = {
      EC2: 'EC2',
      RDS: 'RDS',
      S3: 'S3',
      LAMBDA: 'LAMBDA',
      EKS: 'EKS',
      CLOUDFRONT: 'CDN',
      OTHER: 'OTHER'
    };
    for (const [manual, resourceType] of Object.entries(
      MANUAL_RESOURCE_TYPE_MAP
    )) {
      expect([manual, categoryOf(resourceType)]).toEqual([
        manual,
        expected[manual as keyof typeof MANUAL_RESOURCE_TYPE_MAP]
      ]);
    }
  });

  it('gives identical filter and summary counts for the demo dataset (EC2 9, NETWORKING 4)', () => {
    const visible = demoResources.filter((r) => !r.isDeleted);
    const summary: Record<string, number> = {};
    for (const r of visible) {
      const category = categoryOf(r.resourceType);
      summary[category] = (summary[category] ?? 0) + 1;
    }

    for (const key of serviceKeys) {
      const filtered = visible.filter((r) =>
        filterMatches(key, r.resourceType)
      ).length;
      expect([key, filtered]).toEqual([key, summary[key] ?? 0]);
    }
    expect(summary.EC2).toBe(9);
    expect(summary.NETWORKING).toBe(4);
  });
});
