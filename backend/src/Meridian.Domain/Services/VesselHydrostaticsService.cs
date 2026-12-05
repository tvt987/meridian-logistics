using Meridian.Domain.Models;

namespace Meridian.Domain.Services;

public interface IVesselHydrostaticsService
{
    VesselHydrostaticsResponse ComputeHydrostatics(VesselHydrostaticsRequest request);
    AdmiraltyPropulsionResponse ComputeAdmiraltyPropulsion(AdmiraltyPropulsionRequest request);
}

public sealed class VesselHydrostaticsService : IVesselHydrostaticsService
{
    public const double SolasRegulatoryMinGmMeters = 0.15;
    public const double ImoVlsfoCo2Factor = 3.114;

    public VesselHydrostaticsResponse ComputeHydrostatics(VesselHydrostaticsRequest request)
    {
        var lightship = Math.Max(100.0, request.LightshipTonnes);
        var lightshipKg = Math.Max(0.1, request.LightshipKgMeters);
        var km = Math.Max(0.5, request.KmMeters);
        var fsm = Math.Max(0.0, request.FreeSurfaceMomentTonnesM);
        var lcf = request.LcfMeters;
        var mct = Math.Max(1.0, request.MctTonnesMPerCm);
        var lbp = Math.Max(50.0, request.LbpMeters ?? 350.0);
        var baseDraft = Math.Max(2.0, request.BaseDraftMeters ?? 10.4);
        var tpc = Math.Max(1.0, request.TpcTonnesPerCm ?? 118.0);

        double totalCargo = 0.0;
        double sumWz = 0.0;
        double heelingMoment = 0.0;
        double trimmingMoment = 0.0;

        if (request.Loads is not null)
        {
            foreach (var load in request.Loads)
            {
                var w = Math.Max(0.0, load.WeightTonnes);
                totalCargo += w;
                sumWz += w * load.ZMeters;
                heelingMoment += w * load.YMeters;
                trimmingMoment += w * (load.XMeters - lcf);
            }
        }

        var displacement = lightship + totalCargo;
        var kg = (lightship * lightshipKg + sumWz) / displacement;
        var fsc = fsm / displacement;
        var gm = km - kg - fsc;
        var solasGmCompliant = gm >= SolasRegulatoryMinGmMeters;

        var effectiveGmForHeel = Math.Max(0.05, gm);
        var heelRad = Math.Atan(heelingMoment / (displacement * effectiveGmForHeel));
        var heelDeg = heelRad * (180.0 / Math.PI);
        var gz = gm * Math.Sin(Math.Abs(heelRad));

        // Longitudinal trim Delta-T (m) = sum(w_i * (x_i - LCF)) / (MCT * 100)
        var trimMeters = trimmingMoment / (mct * 100.0);
        var trimPitchRad = Math.Atan(trimMeters / lbp);
        var trimPitchDeg = trimPitchRad * (180.0 / Math.PI);

        var meanDraft = baseDraft + totalCargo / (tpc * 100.0);
        var fwdDraft = meanDraft - 0.5 * trimMeters;
        var aftDraft = meanDraft + 0.5 * trimMeters;

        var absHeel = Math.Abs(heelDeg);
        var status = !solasGmCompliant || absHeel > 4.5
            ? "SOLAS_NON_COMPLIANT"
            : gm < 0.8 || absHeel >= 2.0
                ? "SOLAS_ADVISORY"
                : "SOLAS_COMPLIANT";

        return new VesselHydrostaticsResponse(
            DisplacementTonnes: Round2(displacement),
            TotalCargoTonnes: Round2(totalCargo),
            KgMeters: Round4(kg),
            KmMeters: Round4(km),
            FscMeters: Round4(fsc),
            GmMeters: Round4(gm),
            SolasGmCompliant: solasGmCompliant,
            HeelingMomentTonnesM: Round2(heelingMoment),
            HeelAngleRad: Round4(heelRad),
            HeelAngleDeg: Round4(heelDeg),
            GzRightingArmMeters: Round4(gz),
            TrimmingMomentTonnesM: Round2(trimmingMoment),
            TrimMeters: Round4(trimMeters),
            TrimPitchRad: Round4(trimPitchRad),
            TrimPitchDeg: Round4(trimPitchDeg),
            MeanDraftMeters: Round4(meanDraft),
            ForwardDraftMeters: Round4(fwdDraft),
            AftDraftMeters: Round4(aftDraft),
            ComplianceStatus: status);
    }

    public AdmiraltyPropulsionResponse ComputeAdmiraltyPropulsion(AdmiraltyPropulsionRequest request)
    {
        var speed = Math.Clamp(request.SpeedKnots, 4.0, 30.0);
        var refSpeed = Math.Max(4.0, request.ReferenceSpeedKnots);
        var refFuel = Math.Max(1.0, request.ReferenceFuelTonnesPerDay);
        var distance = Math.Max(1.0, request.DistanceNauticalMiles);
        var vlsfoPrice = Math.Max(0.0, request.VlsfoPriceUsdPerTonne ?? 640.0);
        var carbonPrice = Math.Max(0.0, request.EuEtsCarbonUsdPerTonneCo2 ?? 88.0);
        var etsCoverage = Math.Clamp(request.EuEtsCoverageRatio ?? 0.5, 0.0, 1.0);
        var dailyDemurrage = Math.Max(0.0, request.DailyDemurrageUsd ?? 38000.0);

        var ratio = speed / refSpeed;
        var dailyFuel = refFuel * ratio * ratio * ratio;
        var transitDays = distance / (24.0 * speed);
        var voyageFuel = dailyFuel * transitDays;
        var co2 = voyageFuel * ImoVlsfoCo2Factor;

        var bunkerCost = voyageFuel * vlsfoPrice;
        var carbonTax = co2 * etsCoverage * carbonPrice;
        var demurrage = transitDays * dailyDemurrage;
        var total = bunkerCost + carbonTax + demurrage;

        return new AdmiraltyPropulsionResponse(
            SpeedKnots: Round2(speed),
            ReferenceSpeedKnots: Round2(refSpeed),
            DistanceNauticalMiles: Round2(distance),
            TransitDays: Round4(transitDays),
            DailyFuelTonnes: Round4(dailyFuel),
            VoyageFuelTonnes: Round4(voyageFuel),
            Co2Tonnes: Round2(co2),
            BunkerCostUsd: Round2(bunkerCost),
            CarbonTaxUsd: Round2(carbonTax),
            DemurrageCostUsd: Round2(demurrage),
            TotalVoyageCostUsd: Round2(total));
    }

    private static double Round2(double v) => Math.Round(v, 2, MidpointRounding.AwayFromZero);
    private static double Round4(double v) => Math.Round(v, 4, MidpointRounding.AwayFromZero);
}
