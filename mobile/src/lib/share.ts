import { Share } from 'react-native';
import { SITE_URL } from './config';

/** Shares a report's public page on the website. */
export async function shareReport(id: string, title: string): Promise<void> {
  const url = `${SITE_URL}/issues/${id}`;
  try {
    await Share.share({ title, message: `${title}, on CivicSense\n${url}` });
  } catch {
    // The person closed the share sheet.
  }
}
