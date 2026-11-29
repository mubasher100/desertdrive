import { MedusaService } from "@medusajs/framework/utils"
import Place from "./models/place"
import PlaceMiss from "./models/place-miss"

/** Data access only. Ranking, the import and the missing-place rules live outside the module. */
class PlaceIndexModuleService extends MedusaService({
  Place,
  PlaceMiss,
}) {}

export default PlaceIndexModuleService
