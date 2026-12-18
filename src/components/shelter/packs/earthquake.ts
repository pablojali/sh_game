import baseImg from '@/assets/shelter/base.webp';
import batteryImg from '@/assets/shelter/battery.webp';
import hatch_openImg from '@/assets/shelter/hatch-open.webp';
import lanternImg from '@/assets/shelter/lantern.webp';
import lantern_offImg from '@/assets/shelter/lantern-off.webp';
import litImg from '@/assets/shelter/lit.webp';
import medicalImg from '@/assets/shelter/medical.webp';
import radioImg from '@/assets/shelter/radio.webp';
import rain_collectorImg from '@/assets/shelter/rain-collector.webp';
import rimImg from '@/assets/shelter/rim.webp';
import sky_dayImg from '@/assets/shelter/sky-day.webp';
import solar_panelsImg from '@/assets/shelter/solar-panels.webp';
import ventilationImg from '@/assets/shelter/ventilation.webp';
import wardrobe_openImg from '@/assets/shelter/wardrobe-open.webp';
import water_0Img from '@/assets/shelter/water-0.webp';
import water_1Img from '@/assets/shelter/water-1.webp';
import water_2Img from '@/assets/shelter/water-2.webp';
import water_3Img from '@/assets/shelter/water-3.webp';
import { FLOOR, GROUND_Y, type ShelterPack } from './types';

/** The earthquake shelter: the painting in src/assets/shelter, cut by scripts/shelter-layers.py. */
export const earthquakeShelter: ShelterPack = {
  layers: {
    'sky-day': { src: sky_dayImg, x: 0, y: 0, w: 1376, h: 220 },
    rim: { src: rimImg, x: 100, y: 131, w: 956, h: 27 },
    base: { src: baseImg, x: 0, y: 133, w: 1376, h: 641 },
    lit: { src: litImg, x: 0, y: 134, w: 1376, h: 640 },
    'solar-panels': { src: solar_panelsImg, x: 885, y: 51, w: 372, h: 114 },
    'rain-collector': { src: rain_collectorImg, x: 322, y: 65, w: 269, h: 563 },
    ventilation: { src: ventilationImg, x: 786, y: 16, w: 266, h: 313 },
    battery: { src: batteryImg, x: 115, y: 553, w: 115, h: 105 },
    radio: { src: radioImg, x: 654, y: 452, w: 57, h: 90 },
    medical: { src: medicalImg, x: 1030, y: 507, w: 56, h: 50 },
    'water-0': { src: water_0Img, x: 365, y: 462, w: 171, h: 164 },
    'water-1': { src: water_1Img, x: 366, y: 462, w: 170, h: 164 },
    'water-2': { src: water_2Img, x: 366, y: 462, w: 174, h: 164 },
    'water-3': { src: water_3Img, x: 366, y: 453, w: 174, h: 174 },
    'hatch-open': { src: hatch_openImg, x: 142, y: 68, w: 166, h: 108 },
    lantern: { src: lanternImg, x: 511, y: 279, w: 80, h: 157 },
    'lantern-off': { src: lantern_offImg, x: 511, y: 280, w: 79, h: 156 },
    'wardrobe-open': { src: wardrobe_openImg, x: 845, y: 370, w: 165, h: 263 },
  },
  marks: {
    solar: { x: 1240, y: 60 },
    rain: { x: 600, y: 80 },
    vent: { x: 880, y: 300 },
    battery: { x: 225, y: 553 },
    radio: { x: 716, y: 496 },
    medical: { x: 1086, y: 507 },
    lantern: { x: 540, y: 400 },
    ventGrill: { x: 846, y: 322 },
    filter: { x: 452, y: 446 },
    smoke: { x: 848, y: 12 },
  },
  hotspots: {
    hatch: { x: 232, y: 420 },
    radio: { x: 682, y: 512 },
    journal: { x: 586, y: 530 },
    medical: { x: 1058, y: 531 },
  },
  spots: {
    bed: { x: 1180, y: FLOOR },
    // Beside the table's right end (it spans about x 550–752), facing it: where the chair of the
    // sitting sprite stands, so sitting down to eat happens on the spot.
    table: { x: 784, y: FLOOR },
    center: { x: 1000, y: FLOOR },
    stores: { x: 800, y: FLOOR },
    water: { x: 452, y: FLOOR },
    power: { x: 872, y: FLOOR },
    // Foot of the access ladder: surface kit is serviced from the shaft, not outside.
    hatch: { x: 232, y: FLOOR },
  },
  hatchTop: { x: 226, y: GROUND_Y },
  wardrobe: { x: 928, y: FLOOR },
};
