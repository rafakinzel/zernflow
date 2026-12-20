/**
 * The ActiveCampaign list of the launch in course, "[L24] RD - Jan 2027".
 * Change it for each launch: only this list's signups are recorded, so only
 * its people are recognised as already signed up.
 *
 * Just the number, outside the sales area, because the Central's door needs it
 * to check an event's flow and must not import anything from lib/sales.
 */
export const CURRENT_LAUNCH_LIST_ID = "26";

/**
 * The VIP group of the launch in course. The reminder a lead magnet sends to
 * whoever is already signed up always carries this link, whatever the
 * Central's routine sends (Rafa, 21/12/2026: an old routine must not be able
 * to break the flow or put a calendar in it). Change it with the list.
 */
export const CURRENT_LAUNCH_VIP_GROUP = "https://chat.whatsapp.com/LpwqkFdrkNDGJ1GHs8p0VO";
