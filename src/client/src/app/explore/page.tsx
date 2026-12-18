import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExploreView } from '@/components/explore/ExploreView';
import { FeedSkeleton } from '@/components/explore/FeedStates';

export const metadata: Metadata = {
  title: 'Explore Polls — Pollaris',
  description: 'Browse open community polls by topic, search them and see what people think.',
};

export default function ExplorePage() {
  // The filters live in the URL, and useSearchParams needs a Suspense boundary in a static page.
  return (
    <Suspense fallback={<FeedSkeleton />}>
      <ExploreView />
    </Suspense>
  );
}
