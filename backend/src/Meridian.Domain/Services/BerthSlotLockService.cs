using System.Security.Cryptography;
using System.Text;
using Meridian.Domain.Data;
using Meridian.Domain.Models;

namespace Meridian.Domain.Services;

public interface IBerthSlotLockService
{
    BerthLockOutcome AcquireLock(string idempotencyKey, BerthSlotLockRequest request);
}

public sealed record BerthLockOutcome(
    int HttpStatus,
    BerthSlotLockResponse Payload);

public sealed class BerthSlotLockService : IBerthSlotLockService
{
    private readonly object _gate = new();
    private readonly Dictionary<string, (string LockId, string VesselName, DateTimeOffset ExpiresAtUtc)> _activeLocks =
        new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, (string BerthId, string VesselName, BerthSlotLockResponse Receipt)> _idempotency =
        new(StringComparer.Ordinal);

    public BerthLockOutcome AcquireLock(string idempotencyKey, BerthSlotLockRequest request)
    {
        var key = (idempotencyKey ?? string.Empty).Trim();
        var berthId = (request.BerthId ?? string.Empty).Trim().ToUpperInvariant();
        var vesselName = (request.VesselName ?? string.Empty).Trim();
        var carrierCode = (request.CarrierCode ?? string.Empty).Trim().ToUpperInvariant();

        if (string.IsNullOrWhiteSpace(key) ||
            string.IsNullOrWhiteSpace(vesselName) ||
            string.IsNullOrWhiteSpace(carrierCode) ||
            request.DepositUsd < 500m)
        {
            return new BerthLockOutcome(
                400,
                new BerthSlotLockResponse(
                    "ERROR",
                    null,
                    berthId,
                    vesselName,
                    carrierCode,
                    DateTimeOffset.UtcNow,
                    "Valid Idempotency-Key, vesselName, carrierCode, and depositUsd >= 500 are required."));
        }

        if (!MeridianCatalog.Berths.ContainsKey(berthId))
        {
            return new BerthLockOutcome(
                404,
                new BerthSlotLockResponse(
                    "ERROR",
                    null,
                    berthId,
                    vesselName,
                    carrierCode,
                    DateTimeOffset.UtcNow,
                    $"Berth slot '{berthId}' not found at Cai Mep Terminal."));
        }

        lock (_gate)
        {
            var now = DateTimeOffset.UtcNow;

            if (_idempotency.TryGetValue(key, out var prior))
            {
                if (!string.Equals(prior.BerthId, berthId, StringComparison.OrdinalIgnoreCase) ||
                    !string.Equals(prior.VesselName, vesselName, StringComparison.Ordinal))
                {
                    return new BerthLockOutcome(
                        409,
                        new BerthSlotLockResponse(
                            "CONFLICT",
                            prior.Receipt.LockId,
                            berthId,
                            vesselName,
                            carrierCode,
                            prior.Receipt.ExpiresAtUtc,
                            "Idempotency-Key was already bound to another berth or vessel."));
                }

                var replayed = prior.Receipt with
                {
                    IdempotencyStatus = "REPLAYED",
                    Detail = $"Idempotent replay returned active berth lock {prior.Receipt.LockId}."
                };
                return new BerthLockOutcome(200, replayed);
            }

            if (_activeLocks.TryGetValue(berthId, out var existing) && existing.ExpiresAtUtc > now)
            {
                return new BerthLockOutcome(
                    409,
                    new BerthSlotLockResponse(
                        "CONFLICT",
                        existing.LockId,
                        berthId,
                        vesselName,
                        carrierCode,
                        existing.ExpiresAtUtc,
                        $"Berth {berthId} is already locked by {existing.VesselName} ({existing.LockId})."));
            }

            var lockId = ComputeLockId($"{berthId}|{key}|{vesselName}");
            var expires = now.AddHours(24);
            var created = new BerthSlotLockResponse(
                "CREATED",
                lockId,
                berthId,
                vesselName,
                carrierCode,
                expires,
                $"Exclusive 24h berth slot {berthId} locked for {vesselName}.");

            _activeLocks[berthId] = (lockId, vesselName, expires);
            _idempotency[key] = (berthId, vesselName, created);

            return new BerthLockOutcome(201, created);
        }
    }

    private static string ComputeLockId(string seed)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(seed));
        var hex = Convert.ToHexString(hash)[..6];
        return $"BERTH-2026-{hex}";
    }
}
