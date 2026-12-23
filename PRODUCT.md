# Server Radar — product

Server Radar is an independent site at <https://radar.iodev.org>. It tracks
Hetzner's dedicated server auction (Serverbörse) and Hetzner Cloud
availability. It is not affiliated with Hetzner.

## Who it is for

People who rent Hetzner hardware and care about the price: homelab owners,
indie developers, small hosting and SaaS operators. They know what a Ryzen
7 7700 or an ECC requirement is. They do not want to refresh the auction
page every hour.

## Jobs to be done

1. **Find a fitting server at a good price now.** Filter the live auction,
   and the fixed-price catalogue, by CPU, RAM, disks, location and extras.
   See the matching servers ranked by price.
2. **Know whether a price is good.** For any filter, see how the cheapest
   matching price has moved over the last 90 days, or over a year and
   longer once the history reaches that far.
3. **Get told when it appears.** Save a filter with a target price. Get a
   notification (email, browser, Discord or webhook) when a matching server
   reaches it. An alert whose target is already met fires on the next
   import. An alert fires once and then moves to the alert history, or keeps
   watching for 30 days if its owner asks it to: it then reports every new
   matching server once, by email at most 3 times a day.
4. **Get a cloud server type where it is sold out.** See which Hetzner Cloud
   server types are available in which location. Get notified when one
   becomes available: once, or for 30 days if the alert's owner asks it to
   keep watching, then by email at most every 8 hours.
5. **Let an agent do it.** The same search, price history and alerts over MCP.

## What success looks like

- A first-time visitor sees live servers and prices on the first screen.
- The site works without an account. An account exists only for alerts.
- Alerts fire within one import cycle (about a minute) of a matching
  listing appearing (one that has used up its emails, and has no other
  channel, waits for the next day), and never fire for a server that does not match.

## Non-goals

- Ad-hoc SQL analytics in the browser. The raw history is published as a
  dataset instead.
- Providers other than Hetzner.
- Buying, reselling or brokering servers.
- Guarantees faster than the import cycle, or about Hetzner's own data.
