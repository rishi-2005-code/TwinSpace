# Connect a measurement to a place

Open a twin that you built. Press **P**, pick a location, name the pin and select **Sensor**. Enter a unit and optional low or high threshold. Save the pin. The sensor tools appear below the form. Authored samples only store browser-local annotations.

1. Use **New reading → Record** to test the pin manually.
2. Select **Create write key** and copy the one-time command. The key allows a device to submit numbers to just this pin. It cannot read the project or its history.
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

The server timestamps each reading in Unix milliseconds. Submitted values must be finite numbers between −10¹² and 10¹². Units are labels on pins. The device must supply values in those units.

| HTTP status | Meaning |
| --- | --- |
| 201 | Reading stored. The response includes `time` and `value`. |
| 401 | Missing or invalid credential, or an unknown sensor. |
| 422 | Invalid reading. Check the JSON payload. |
| 429 | Wait at least one second between writes to the same pin. |

The server retains up to 1,000 readings per sensor. The studio displays the latest 64, refreshing about every six seconds while the twin is visible. It highlights values strictly below the low threshold or above the high threshold. Check the displayed timestamp for freshness. The studio does not send emergency notifications or control equipment.
