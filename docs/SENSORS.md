# Connect a measurement to a place

Open a twin that you built. Use the public studio for manual entries or the server edition for device submissions. Press **P**, pick a location, name the pin and select **Sensor**. Enter a unit and optional low or high threshold. Save the pin. The sensor tools appear below the form. Northline Works includes illustrative temperature readings. Sample edits stay in local storage.

1. Use **New reading → Record** to test the pin manually.
2. On the server edition, as project owner, select **Create write key** and copy the one-time command. The key allows a device to submit numbers to just this pin. It cannot read the project or its history.
3. Run the command from a device that can reach the server. Replace the example value. In production, load the key from a secret store and use HTTPS. A device's own `localhost` refers to that device, so use the protected server address when sending from another machine.
4. Reopen the pin to inspect the chart or rotate the key. Replacing or revoking a key invalidates it immediately. Changing the pin to another type or deleting it also erases its history.

## Write API

The studio generates the endpoint and token. The following example uses shell variables to keep credentials out of the repository.

```sh
curl --fail-with-body --request POST \
  "$TWINSPACE_BASE_URL/api/ingest/$PROJECT_ID/$PIN_ID" \
  --header "Content-Type: application/json" \
  --header "Authorization: Bearer $TWINSPACE_WRITE_KEY" \
  --data '{"value":21.5}'
```

The server timestamps receipt of each reading in Unix milliseconds. It uses that time as the observation time by default. Submitted values must be finite numbers between −10¹² and 10¹². Units are labels on pins. The device must supply values in those units.

| HTTP status | Meaning |
| --- | --- |
| 200 | The same event was already stored. The response repeats its original times and value. |
| 201 | Reading stored. The response includes `time`, `received` and `value`. |
| 401 | Missing or invalid credential, or an unknown sensor. |
| 409 | Conflicting event ID or observation time at or before the last measurement. |
| 422 | Invalid payload or observation outside the previous 24 hours. |
| 429 | Wait at least one second between writes to the same pin. |

The server retains up to 1,000 readings per sensor. The studio displays the latest 64, refreshing about every six seconds while the twin is visible. It highlights values strictly below the low threshold or above the high threshold. Check the displayed timestamp for freshness. The studio does not send emergency notifications or control equipment.


## Operations view

Use **Operations → Sensors** to find an instrument by tag or name. Set **Stale after (minutes)** on a pin for a freshness warning. A blank field or zero disables that check. Setting a stale limit changes the displayed status without deleting or inventing readings. A sensor that has never reported shows **No reading**.

**Operations → Reports → Readings** exports up to 1,000 retained entries per sensor with UTC timestamps. The server API returns the latest 64 entries by default. Authorized project members can request `GET /api/projects/{id}/sensors?full=true` for the full retained window. The browser edition uses its local data.

Viewers can inspect readings. Editors and owners may enter values and edit limits. Owners alone can issue, rotate and revoke device keys or delete a connected sensor. The project activity list includes manual entries and credential lifecycle events. It never includes the plaintext key. Portable project files retain the numeric history without granting device access.

## Reliable device submissions

For a retryable request, send a stable `eventId` in the JSON body. Use 1–64 letters, digits, underscores or dashes and avoid reserved property names. For delayed observations, also include `observedAt` as an integer Unix millisecond value. A device can capture a reading once, save this body and reuse it if the response gets lost.

```sh
observed_ms="$(date +%s)000"
body=$(printf '{"value":21.5,"eventId":"fan-%s","observedAt":%s}' "$observed_ms" "$observed_ms")
curl --fail-with-body --request POST \
  "$TWINSPACE_BASE_URL/api/ingest/$PROJECT_ID/$PIN_ID" \
  --header "Content-Type: application/json" \
  --header "Authorization: Bearer $TWINSPACE_WRITE_KEY" \
  --data "$body"
```

Retry with the same key, value, observation time and event ID. Duplicate detection lasts while that event remains in the retained history and the same key is in use. Key rotation and portable transfers reset this guarantee. Send buffered readings oldest first and space new requests at least one second apart. The server rejects future observations, observations over a day old, and timestamps that fail to advance the pin’s clock. Check device clock synchronization if a request fails.

## Investigate an event

In **Operations → Sensors**, select a graph to fetch the channel’s retained history. Use the time windows and the slider or arrow keys to inspect observations. A break shows a gap longer than the pin’s stale interval. Times on screen use the reader’s time zone. CSV timestamps use UTC. Device delay is the difference between receipt and observation and can include clock error.

A threshold event groups consecutive readings outside the same limit, splitting at gaps, direction changes and readings back within limits. The event list reflects the selected window and the **current** limits. A single reading cannot establish how long equipment was out of range. Choose **Export events** for every matching event in that window. For an asset with edit access, **Create order** opens a draft for investigation. Review the details before saving.

`GET /api/projects/{id}/sensors?full=true&sensor={pinId}` restricts the response to one sensor. A connection failure preserves prior readings with a warning. The studio retries on reconnect, when the tab becomes visible and every six seconds while in view.
