# RAVY college directory

The 14 existing campus profiles stay in place and retain their IDs for housing, food, event, and browser preferences. Thirteen profiles also match AISHE codes. The bulk import adds institution name, campus address, locality, institution type and official AISHE code, not personal contact information, websites, admission claims or accounts.

Primary source: [All India Survey on Higher Education institutional directory](https://dashboard.aishe.gov.in/hedirectory/), Ministry of Education. An [official college directory PDF](https://unnatbharatabhiyan.gov.in/public/uploads/aishe_codes/College%20Institution%20AISHE%20Code.pdf) is available for cross-checks. For the machine-readable import, the official source endpoint was unavailable, so the build uses the public AISHE data export preserved by [indian-institutions-data, commit 1157a585](https://github.com/arpitagarwala/indian-institutions-data/tree/1157a585fd330afd71406dfb39d6f532589b9d2a/data/json). Its extraction script requests survey year 2020, but the returned directory contains newer institutions too. The mirror commit timestamp is 31 March 2026; it is not a guarantee that the records are current for admissions or that every campus is present. Check the AISHE portal and each institution's official site for current status.

Coverage:
- Mumbai: Mumbai City and Mumbai Suburban AISHE records with a local campus location.
- Navi Mumbai: based on campus locality, postal codes and addresses, including the Panvel side; not all of Thane or Raigad.
- Pune: Pune city, Pimpri-Chinchwad and surrounding campus areas such as Hinjawadi. Does not imply coverage of the entire Pune district.
- Exclude rows whose address cannot support placement in one of the original Maharashtra city groups. Distinct AISHE-coded constituent institutes may share a campus. The directory does not assert a college partnership or verify courses.

To refresh, place the public export’s colleges.json into a temporary directory as backup.json, universities.json as universities-backup.json, and standalones.json as standalones-backup.json. Run python scripts/import-colleges.py followed by the path to that directory. Spot-check addresses and counts, especially city boundaries, before publishing.

## Bengaluru

Bengaluru includes all 1,678 coded institutions classified as **Bengaluru Urban** in the same pinned AISHE export: 1,224 college records, 32 university-level institutions and 422 standalone institutions. It excludes records explicitly under Bengaluru Rural or South. District boundaries differ from city limits. It is an export snapshot, not a live accreditation or admissions check. Locality is inferred from the campus address; addresses without a confident match use Bengaluru Urban.

### Delhi
The Delhi catalogue uses the same pinned [AISHE mirror](https://github.com/arpitagarwala/indian-institutions-data/tree/1157a585fd330afd71406dfb39d6f532589b9d2a/data/json) as Bengaluru. It includes all NCT-of-Delhi-tagged entries in the three source categories except C-32909, which the [GGSIPU prospectus](https://www.ipu.ac.in/adm2026/adm2026br/br280126ugprg/ch13.pdf#page=2) confirms is in Greater Noida. The address for C-32849 is corrected to Najafgarh using the [November 2026 GGSIPU notice](https://www.ipu.ac.in/Pubinfo2026/nt131120260420.pdf#page=32). The result is 372 searchable entries: 217 colleges, 32 university-level institutions and 123 standalone institutions. This is snapshot coverage, not a live accreditation or enrolment guarantee. Addresses are sanitized, neighbourhoods use known address matches with district fallbacks, and common names such as SRCC, IIT Delhi and DU also work in search. Regenerate with `python scripts/import-delhi-colleges.py /path/to/snapshot-json-directory`.
