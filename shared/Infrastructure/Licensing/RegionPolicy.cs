using System.Text.Json;
namespace Marketplace.Shared.Licensing;

// Explicit supplier/publisher evidence, never inferred from the marketing region.
public sealed record RegionPolicy(string Mode = "UNKNOWN", string[]? Countries = null, string? Source = null)
{
    private static readonly HashSet<string> IsoCodes = new("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".Split(' '), StringComparer.Ordinal);
    public static bool IsCountry(string? code) => code is not null && IsoCodes.Contains(code);
    public bool IsValid() => Mode switch
    {
        "UNKNOWN" => (Countries is null || Countries.Length == 0) && string.IsNullOrWhiteSpace(Source),
        "ALLOW" or "DENY" => Countries is { Length: > 0 and <= 249 } && Countries.All(IsCountry)
            && Countries.Distinct(StringComparer.Ordinal).Count() == Countries.Length
            && !string.IsNullOrWhiteSpace(Source) && Source.Length <= 1000,
        _ => false
    };
    public bool Allows(string? country) => IsValid() && (Mode == "UNKNOWN" ||
        (IsCountry(country) && (Mode == "ALLOW" ? Countries!.Contains(country!) : !Countries!.Contains(country!))));
    public static RegionPolicy Read(string? json) => json is null ? new() : JsonSerializer.Deserialize<RegionPolicy>(json) ?? throw new InvalidOperationException("Missing region policy");
    public static string Write(RegionPolicy policy) => JsonSerializer.Serialize(policy);
}
