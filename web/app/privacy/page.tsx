import type { Metadata } from 'next';
import { CommunityLayout } from '@/components/layout/CommunityLayout';

export const metadata: Metadata = { title: 'Privacy' };

const POINTS: [string, string][] = [
  ['Reports are public', 'Title, description, category, the pinned location and photos of a report are visible to everyone, because public pressure is part of how civic issues get fixed.'],
  ['Anonymous reporting', 'If you post anonymously your name is not shown anywhere public and is not readable by other users through the API. CivicSense moderators can see who reported it to deal with abuse.'],
  ['Photos', 'Photos are re-encoded on your device before upload, which removes embedded metadata including the camera’s GPS position. They are stored in a private bucket and served through short-lived links. In feeds they stay blurred until a viewer chooses to see them. Avoid photographing faces and number plates.'],
  ['Your location', 'Your device location is used only to place the pin you choose and to show nearby reports. CivicSense never shows where a reporter was, and “near you” uses a rounded area stored only on your device.'],
  ['AI processing', 'Report text and up to three photos are sent to Google’s Gemini API to suggest categories, structure the report, detect duplicates and spam. Results are stored for auditing. AI never publishes, removes or routes anything without rules and people in the loop.'],
  ['Authorities', 'CivicSense does not send your personal contact details to authorities. When you file on an official portal you share your details with that body directly, under its own terms.'],
  ['Your data', 'You can edit or withdraw a report until an authority acts on it, delete your comments, and change your notification preferences at any time.'],
];

export default function PrivacyPage() {
  return (
    <CommunityLayout>
      <h1 className="text-[26px] leading-tight tracking-tight font-bold">Privacy notes</h1>
      <p className="text-sm text-text-muted mt-1">Plain-language summary of what CivicSense does with your information.</p>
      <dl className="mt-5 space-y-4">
        {POINTS.map(([t, d]) => (
          <div key={t}><dt className="text-sm font-semibold">{t}</dt><dd className="text-sm text-text-secondary mt-0.5 leading-relaxed">{d}</dd></div>
        ))}
      </dl>
    </CommunityLayout>
  );
}
