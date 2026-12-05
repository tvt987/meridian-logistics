using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Meridian.Domain.Models;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Meridian.Api.Tests;

public sealed class GoldenVectorsParityTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    public GoldenVectorsParityTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    private static JsonDocument LoadGoldenVectors()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "tests", "golden_vectors.json");
            if (File.Exists(candidate))
            {
                return JsonDocument.Parse(File.ReadAllText(candidate));
            }
            dir = dir.Parent;
        }
        throw new FileNotFoundException("Could not locate shared tests/golden_vectors.json from test output directory.");
    }

    [Fact]
    public async Task HydrostaticsEndpoint_MatchesAllSharedGoldenVectors_SolasGmHeelAndTrim()
    {
        using var doc = LoadGoldenVectors();
        var vectors = doc.RootElement.GetProperty("hydrostaticsVectors").EnumerateArray().ToList();
        Assert.True(vectors.Count >= 3);

        foreach (var vec in vectors)
        {
            var inputEl = vec.GetProperty("input");
            var expectedEl = vec.GetProperty("expected");
            var tol = vec.GetProperty("tolerance").GetDouble();

            var req = JsonSerializer.Deserialize<VesselHydrostaticsRequest>(inputEl.GetRawText(), JsonOpts);
            Assert.NotNull(req);

            var resp = await _client.PostAsJsonAsync("/api/v1/vessel/hydrostatics", req);
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

            var actual = await resp.Content.ReadFromJsonAsync<VesselHydrostaticsResponse>(JsonOpts);
            Assert.NotNull(actual);

            Assert.InRange(Math.Abs(actual.DisplacementTonnes - expectedEl.GetProperty("displacementTonnes").GetDouble()), 0, 0.05);
            Assert.InRange(Math.Abs(actual.KgMeters - expectedEl.GetProperty("kgMeters").GetDouble()), 0, tol);
            Assert.InRange(Math.Abs(actual.FscMeters - expectedEl.GetProperty("fscMeters").GetDouble()), 0, tol);
            Assert.InRange(Math.Abs(actual.GmMeters - expectedEl.GetProperty("gmMeters").GetDouble()), 0, tol);
            Assert.Equal(expectedEl.GetProperty("solasGmCompliant").GetBoolean(), actual.SolasGmCompliant);
            Assert.InRange(Math.Abs(actual.TrimMeters - expectedEl.GetProperty("trimMeters").GetDouble()), 0, tol);
            Assert.Equal(expectedEl.GetProperty("complianceStatus").GetString(), actual.ComplianceStatus);

            if (expectedEl.TryGetProperty("heelAngleRad", out var heelRadEl))
            {
                Assert.InRange(Math.Abs(actual.HeelAngleRad - heelRadEl.GetDouble()), 0, tol);
            }
            if (expectedEl.TryGetProperty("heelAngleDeg", out var heelDegEl))
            {
                Assert.InRange(Math.Abs(actual.HeelAngleDeg - heelDegEl.GetDouble()), 0, 0.02);
            }
        }
    }

    [Fact]
    public async Task AdmiraltyPropulsionEndpoint_MatchesAllSharedGoldenVectors_CubicFuelAndVoyageScaling()
    {
        using var doc = LoadGoldenVectors();
        var vectors = doc.RootElement.GetProperty("admiraltyPropulsionVectors").EnumerateArray().ToList();
        Assert.True(vectors.Count >= 3);

        foreach (var vec in vectors)
        {
            var tol = vec.GetProperty("tolerance").GetDouble();
            if (vec.TryGetProperty("input", out var inputEl) && vec.TryGetProperty("expected", out var expEl))
            {
                var req = JsonSerializer.Deserialize<AdmiraltyPropulsionRequest>(inputEl.GetRawText(), JsonOpts);
                Assert.NotNull(req);

                var resp = await _client.PostAsJsonAsync("/api/v1/vessel/admiralty-propulsion", req);
                Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

                var actual = await resp.Content.ReadFromJsonAsync<AdmiraltyPropulsionResponse>(JsonOpts);
                Assert.NotNull(actual);

                Assert.InRange(Math.Abs(actual.DailyFuelTonnes - expEl.GetProperty("dailyFuelTonnes").GetDouble()), 0, tol);
                Assert.InRange(Math.Abs(actual.TransitDays - expEl.GetProperty("transitDays").GetDouble()), 0, tol);
                Assert.InRange(Math.Abs(actual.VoyageFuelTonnes - expEl.GetProperty("voyageFuelTonnes").GetDouble()), 0, tol);
                Assert.InRange(Math.Abs(actual.Co2Tonnes - expEl.GetProperty("co2Tonnes").GetDouble()), 0, 0.25);
            }
            else if (vec.TryGetProperty("inputFast", out var fastEl) && vec.TryGetProperty("inputSlow", out var slowEl))
            {
                var fastReq = JsonSerializer.Deserialize<AdmiraltyPropulsionRequest>(fastEl.GetRawText(), JsonOpts)!;
                var slowReq = JsonSerializer.Deserialize<AdmiraltyPropulsionRequest>(slowEl.GetRawText(), JsonOpts)!;

                var fast = await (await _client.PostAsJsonAsync("/api/v1/vessel/admiralty-propulsion", fastReq))
                    .Content.ReadFromJsonAsync<AdmiraltyPropulsionResponse>(JsonOpts);
                var slow = await (await _client.PostAsJsonAsync("/api/v1/vessel/admiralty-propulsion", slowReq))
                    .Content.ReadFromJsonAsync<AdmiraltyPropulsionResponse>(JsonOpts);

                Assert.NotNull(fast);
                Assert.NotNull(slow);
                Assert.InRange(Math.Abs(fast.DailyFuelTonnes / slow.DailyFuelTonnes - vec.GetProperty("expectedDailyFuelRatio").GetDouble()), 0, tol);
                Assert.InRange(Math.Abs(fast.VoyageFuelTonnes / slow.VoyageFuelTonnes - vec.GetProperty("expectedVoyageFuelRatio").GetDouble()), 0, tol);
            }
        }
    }

    [Fact]
    public async Task VietnamCustomsEndpoint_MatchesSharedGoldenVectors_IncludingRcepAndEvfta()
    {
        using var doc = LoadGoldenVectors();
        var vectors = doc.RootElement.GetProperty("vietnamCustomsVectors").EnumerateArray().ToList();
        Assert.True(vectors.Count >= 2);

        foreach (var vec in vectors)
        {
            var req = new CustomsLandedCostRequest(
                PresetId: vec.GetProperty("presetId").GetString()!,
                CustomHsCode: null,
                Regime: vec.GetProperty("regime").GetString()!,
                FobValueUsd: vec.GetProperty("fobValueUsd").GetDecimal(),
                FreightUsd: vec.GetProperty("freightUsd").GetDecimal(),
                InsuranceUsd: vec.GetProperty("insuranceUsd").GetDecimal(),
                UnitQuantity: vec.GetProperty("unitQuantity").GetInt32(),
                VatRatePct: vec.GetProperty("vatRatePct").GetInt32(),
                SctRatePct: vec.GetProperty("sctRatePct").GetDecimal(),
                LocalClearanceFeesUsd: vec.GetProperty("localClearanceFeesUsd").GetDecimal());

            var resp = await _client.PostAsJsonAsync("/api/v1/customs/landed-cost", req);
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

            var actual = await resp.Content.ReadFromJsonAsync<CustomsLandedCostResponse>(JsonOpts);
            Assert.NotNull(actual);
            Assert.Equal(vec.GetProperty("expectedCifUsd").GetDecimal(), actual.CifValueUsd);
            Assert.Equal(vec.GetProperty("expectedDutyRatePct").GetDecimal(), actual.AppliedDutyRatePct);
            Assert.Equal(vec.GetProperty("expectedTotalLandedCostUsd").GetDecimal(), actual.TotalLandedCostUsd);
        }
    }

    [Fact]
    public async Task BerthSlotLockEndpoint_Enforces201Created_200IdempotentReplay_And409Conflict()
    {
        var req = new BerthSlotLockRequest("CM-03", "MV MERIDIAN VANGUARD", "MRDL", "2026-12-05T18:00Z / 24h", 4500m);

        using var msg1 = new HttpRequestMessage(HttpMethod.Post, "/api/v1/berths/lock")
        {
            Content = JsonContent.Create(req)
        };
        msg1.Headers.Add("Idempotency-Key", "XUNIT-BERTH-CM03-KEY1");
        var resp1 = await _client.SendAsync(msg1);
        Assert.Equal(HttpStatusCode.Created, resp1.StatusCode);
        var lock1 = await resp1.Content.ReadFromJsonAsync<BerthSlotLockResponse>(JsonOpts);
        Assert.NotNull(lock1);
        Assert.Equal("CREATED", lock1.IdempotencyStatus);

        // Idempotent Replay -> 200 OK
        using var msg2 = new HttpRequestMessage(HttpMethod.Post, "/api/v1/berths/lock")
        {
            Content = JsonContent.Create(req)
        };
        msg2.Headers.Add("Idempotency-Key", "XUNIT-BERTH-CM03-KEY1");
        var resp2 = await _client.SendAsync(msg2);
        Assert.Equal(HttpStatusCode.OK, resp2.StatusCode);
        var lock2 = await resp2.Content.ReadFromJsonAsync<BerthSlotLockResponse>(JsonOpts);
        Assert.NotNull(lock2);
        Assert.Equal("REPLAYED", lock2.IdempotencyStatus);
        Assert.Equal(lock1.LockId, lock2.LockId);

        // Contending Vessel -> 409 Conflict
        var rivalReq = req with { VesselName = "MV PACIFIC CHALLENGER", CarrierCode = "PACC" };
        using var msg3 = new HttpRequestMessage(HttpMethod.Post, "/api/v1/berths/lock")
        {
            Content = JsonContent.Create(rivalReq)
        };
        msg3.Headers.Add("Idempotency-Key", "XUNIT-BERTH-CM03-RIVAL");
        var resp3 = await _client.SendAsync(msg3);
        Assert.Equal(HttpStatusCode.Conflict, resp3.StatusCode);
        var lock3 = await resp3.Content.ReadFromJsonAsync<BerthSlotLockResponse>(JsonOpts);
        Assert.NotNull(lock3);
        Assert.Equal("CONFLICT", lock3.IdempotencyStatus);
    }
}
