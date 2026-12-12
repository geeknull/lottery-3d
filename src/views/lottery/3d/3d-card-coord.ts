import { Object3D, Vector3 } from 'three';
import {
  objects, targets, cardSize, sphereRadius, // 3d 变量
} from './3d-core'
import { getSceneData } from './3d-scene-data';

export function spherePoints(count: number) {
  const vector = new Vector3();
  return Array.from({ length: count }, (_, i) => {
    const phi = Math.acos(-1 + 2 * i / count);
    const theta = Math.sqrt(count * Math.PI) * phi;
    const object = new Object3D();
    object.position.setFromSphericalCoords(sphereRadius, phi, theta);
    object.lookAt(vector.copy(object.position).multiplyScalar(2));
    return object;
  });
}

const defaultObj = {targets, objects, cardSize};
const targetsCoord = function ({targets, objects, cardSize} = defaultObj) {
  const { cardList, colCount, rowCount } = getSceneData();
  // table 平铺节点
  for ( let i = 0, l = objects.length; i < l; i ++ ) {
    const currentCardData = cardList[i];
    const object = new Object3D();
    // 默认在中心点，需要减去总画布尺寸的一半
    object.position.x = ( currentCardData.col * (cardSize.width+20) ) - (((colCount+1) * (cardSize.width+20)) / 2);
    object.position.y = - ( currentCardData.row * (cardSize.height+20) ) + (((rowCount+1) * (cardSize.height+20)) / 2);

    targets.table.push( object );
  }

  for (const point of spherePoints(objects.length)) targets.sphere.push(point);

  const vector = new Vector3();
  // helix 螺旋
  for ( let i = 0, l = objects.length; i < l; i ++ ) {

    const theta = i * 0.175 + Math.PI;
    const y = - ( i * 8 ) + 450;

    const object = new Object3D();

    object.position.setFromCylindricalCoords( 900, theta, y );

    vector.x = object.position.x * 2;
    vector.y = object.position.y;
    vector.z = object.position.z * 2;

    object.lookAt( vector );

    targets.helix.push( object );

  }

  // grid 网格
  for ( let i = 0; i < objects.length; i ++ ) {

    const object = new Object3D();

    object.position.x = ( ( i % 5 ) * 400 ) - 800;
    object.position.y = ( - ( Math.floor( i / 5 ) % 5 ) * 400 ) + 800;
    object.position.z = ( Math.floor( i / 25 ) ) * 1000 - 2000;

    targets.grid.push( object );

  }
}
export { targetsCoord }
